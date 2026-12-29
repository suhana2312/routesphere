from __future__ import annotations

import uuid
from typing import Any, Dict, List, Literal, Optional
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field
from app.agent.delayed_shipment_agent import (
    AgentStore,
    decide_approval,
    run_delayed_shipment_workflow,
)
from app.mcp.tools import MCP_TOOLS
from app.pipeline.ingestion import KnowledgeDocInput, KnowledgePipeline
from app.providers.llm import get_llm_provider
from app.security.guardrails import detect_prompt_injection, redact_sensitive_output

app = FastAPI(title="RouteSphere AI & Agentic Service", version="1.0.0")

_pipeline = KnowledgePipeline()
_agent_store = AgentStore()
_metrics: Dict[str, Any] = {
    "requests_total": 0,
    "blocked_injections": 0,
    "fallback_count": 0,
    "total_tokens": 0,
}

# Seed default synthetic knowledge documents at startup
_pipeline.ingest_batch(
    [
        KnowledgeDocInput(
            doc_id="ffffffff-0001-0001-0001-000000000001",
            tenant_id="11111111-1111-1111-1111-111111111111",
            source_type="SHIPMENT_SOP",
            source_ref="sop/delay-escalation-v1",
            title="Delayed Shipment Escalation SOP",
            content="When a shipment ETA exceeds its delivery window by more than 15 minutes, dispatchers must inspect current vehicle telemetry, verify if an available backup vehicle within capacity exists, and either notify the customer or propose a safe reassignment.",
            allowed_roles=["DISPATCHER", "FLEET_ADMIN"],
        ),
        KnowledgeDocInput(
            doc_id="ffffffff-0001-0001-0001-000000000002",
            tenant_id="11111111-1111-1111-1111-111111111111",
            source_type="FLEET_MANUAL",
            source_ref="manual/maintenance-lock-v1",
            title="Vehicle Maintenance Lock Policy",
            content="Vehicles in MAINTENANCE status or with an active blocks_availability maintenance record cannot be assigned to any shipment or route plan.",
            allowed_roles=["DISPATCHER", "FLEET_ADMIN", "DRIVER"],
        ),
    ]
)


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=2, max_length=2000)
    shipment_id: Optional[str] = None


class AgentStartRequest(BaseModel):
    shipment_id: str
    shipment_record: Optional[Dict[str, Any]] = None
    backup_vehicles: Optional[List[Dict[str, Any]]] = None


class ApprovalDecisionRequest(BaseModel):
    decision: Literal["APPROVED", "REJECTED"]
    notes: Optional[str] = None


@app.get("/")
def root():
    return {"service": "routesphere-ai-service", "status": "ok", "docs": "/docs", "health": "/health", "ready": "/ready"}


@app.get("/health")
def health():
    return {"status": "ok", "service": "routesphere-ai-service"}


@app.get("/ready")
def ready():
    return {"status": "ready", "chunks_indexed": len(_pipeline.chunks)}


@app.get("/metrics")
def metrics():
    return _metrics


@app.get("/api/v1/ai/mcp/tools")
def list_mcp_tools():
    return {"success": True, "data": {"tools": [t.model_dump() for t in MCP_TOOLS]}}


@app.post("/api/v1/ai/retrieve")
def retrieve(body: Dict[str, Any], x_tenant_id: str = Header(...), x_user_role: str = Header(...)):
    query = str(body.get("query", ""))
    chunks = _pipeline.retrieve(x_tenant_id, x_user_role, query, top_k=int(body.get("top_k", 3)))
    return {"success": True, "data": {"chunks": chunks}}


@app.post("/api/v1/ai/chat")
def chat(
    req: ChatRequest,
    x_tenant_id: str = Header(...),
    x_user_role: str = Header(...),
    x_correlation_id: str | None = Header(default=None),
):
    _metrics["requests_total"] += 1
    corr_id = x_correlation_id or str(uuid.uuid4())

    blocked, reason = detect_prompt_injection(req.message)
    if blocked:
        _metrics["blocked_injections"] += 1
        return {
            "success": False,
            "error": {"code": "PROMPT_INJECTION_BLOCKED", "message": reason},
            "correlation_id": corr_id,
        }

    chunks = _pipeline.retrieve(x_tenant_id, x_user_role, req.message, top_k=3)
    provider = get_llm_provider()
    system_prompt = (
        "You are RouteSphere Logistics Assistant. Answer ONLY using authorized tenant records. "
        "Distinguish verified facts from recommendations. Never reveal secrets or cross-tenant data."
    )
    llm_res = provider.generate(system_prompt, req.message, chunks)
    if llm_res.is_fallback:
        _metrics["fallback_count"] += 1
    _metrics["total_tokens"] += llm_res.prompt_tokens + llm_res.completion_tokens

    safe_answer = redact_sensitive_output(llm_res.content)
    return {
        "success": True,
        "data": {
            "answer": safe_answer,
            "citations": [{"source_ref": c["source_ref"], "score": c["score"]} for c in chunks],
            "provider": llm_res.provider,
            "model": llm_res.model,
            "prompt_version": llm_res.prompt_version,
            "is_fallback": llm_res.is_fallback,
            "latency_ms": llm_res.latency_ms,
            "disclaimer": "AI-generated recommendation; verify critical dispatch actions in RouteSphere.",
        },
        "correlation_id": corr_id,
    }


@app.post("/api/v1/ai/agent/delayed-shipment")
def start_agent(
    req: AgentStartRequest,
    x_tenant_id: str = Header(...),
    x_user_id: str = Header(...),
    x_user_role: str = Header(...),
):
    try:
        state = run_delayed_shipment_workflow(
            _agent_store,
            tenant_id=x_tenant_id,
            user_id=x_user_id,
            role=x_user_role,
            shipment_id=req.shipment_id,
            shipment_record=req.shipment_record,
            backup_vehicles=req.backup_vehicles,
        )
        return {"success": True, "data": state.model_dump(mode="json")}
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc))


@app.post("/api/v1/ai/approvals/{approval_id}/decide")
def decide(
    approval_id: str,
    req: ApprovalDecisionRequest,
    x_tenant_id: str = Header(...),
    x_user_id: str = Header(...),
    x_user_role: str = Header(...),
):
    try:
        res = decide_approval(
            _agent_store,
            tenant_id=x_tenant_id,
            approval_id=approval_id,
            decider_id=x_user_id,
            decider_role=x_user_role,
            decision=req.decision,
            notes=req.notes,
        )
        return {"success": True, "data": res}
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc))
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
