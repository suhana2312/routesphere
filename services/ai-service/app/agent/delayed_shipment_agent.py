from __future__ import annotations

import uuid
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field
from app.mcp.tools import validate_tool_access

MAX_AGENT_STEPS = 8
MAX_TOOL_CALLS = 10


class AgentExecutionState(BaseModel):
    execution_id: str
    tenant_id: str
    initiated_by: str
    actor_role: str
    shipment_id: str
    status: Literal[
        "RUNNING",
        "AWAITING_APPROVAL",
        "APPROVED",
        "REJECTED",
        "COMPLETED",
        "FAILED",
        "CANCELLED",
        "ESCALATED",
    ] = "RUNNING"
    current_node: str = "INSPECT_SHIPMENT"
    step_count: int = 0
    tool_call_count: int = 0
    tool_trace: List[Dict[str, Any]] = Field(default_factory=list)
    proposed_action: Optional[Dict[str, Any]] = None
    approval_id: Optional[str] = None
    idempotency_key: Optional[str] = None
    final_summary: Optional[str] = None
    error: Optional[str] = None


class AgentStore:
    def __init__(self):
        self.executions: Dict[str, AgentExecutionState] = {}
        self.approvals: Dict[str, Dict[str, Any]] = {}
        self.executed_idempotency_keys: Dict[str, Dict[str, Any]] = {}


def run_delayed_shipment_workflow(
    store: AgentStore,
    tenant_id: str,
    user_id: str,
    role: str,
    shipment_id: str,
    shipment_record: Optional[Dict[str, Any]] = None,
    backup_vehicles: Optional[List[Dict[str, Any]]] = None,
) -> AgentExecutionState:
    if role not in ("DISPATCHER", "FLEET_ADMIN"):
        raise PermissionError(f"Role {role} is not authorized to run Delayed Shipment Resolution Agent")

    exec_id = str(uuid.uuid4())
    state = AgentExecutionState(
        execution_id=exec_id,
        tenant_id=tenant_id,
        initiated_by=user_id,
        actor_role=role,
        shipment_id=shipment_id,
    )

    def record_tool(name: str, args: Dict[str, Any], out: Dict[str, Any]):
        if state.step_count >= MAX_AGENT_STEPS or state.tool_call_count >= MAX_TOOL_CALLS:
            raise RuntimeError("AGENT_BUDGET_EXCEEDED")
        validate_tool_access(name, role)
        state.step_count += 1
        state.tool_call_count += 1
        state.tool_trace.append({"tool": name, "input": args, "output": out})

    # Node 1: Inspect Shipment
    state.current_node = "INSPECT_SHIPMENT"
    ship = shipment_record or {
        "shipment_id": shipment_id,
        "tracking_number": "RS-2026-1001",
        "status": "IN_TRANSIT",
        "is_delayed": True,
        "total_weight_kg": 420,
        "total_volume_m3": 3.2,
    }
    record_tool("get_shipment_status", {"shipment_id": shipment_id, "tenant_id": tenant_id}, ship)

    if not ship.get("is_delayed"):
        state.status = "COMPLETED"
        state.current_node = "COMPLETED"
        state.final_summary = f"Shipment {ship['tracking_number']} is not currently delayed; no reassignment required."
        store.executions[exec_id] = state
        return state

    # Node 2: Check Available Backup Fleet
    state.current_node = "FIND_BACKUP_FLEET"
    candidates = backup_vehicles if backup_vehicles is not None else [
        {
            "vehicle_id": "66666666-0001-0001-0001-000000000002",
            "plate_number": "APX-VAN-02",
            "max_weight_kg": 1800,
            "max_volume_m3": 12,
            "driver_id": "55555555-0001-0001-0001-000000000002",
            "driver_name": "Priya Nair",
        }
    ]
    record_tool(
        "check_vehicle_availability",
        {
            "tenant_id": tenant_id,
            "min_weight_kg": ship.get("total_weight_kg", 100),
            "min_volume_m3": ship.get("total_volume_m3", 1),
        },
        {"vehicles": candidates},
    )

    # Node 3: Validate Constraints & Branch
    state.current_node = "VALIDATE_CONSTRAINTS"
    suitable = [
        v
        for v in candidates
        if v.get("max_weight_kg", 0) >= ship.get("total_weight_kg", 0)
        and v.get("max_volume_m3", 0) >= ship.get("total_volume_m3", 0)
    ]

    if not suitable:
        state.status = "ESCALATED"
        state.current_node = "ESCALATED"
        state.final_summary = "No available backup vehicle meets capacity constraints. Escalated to senior dispatcher."
        store.executions[exec_id] = state
        return state

    best = suitable[0]
    approval_id = str(uuid.uuid4())
    idem_key = f"reassign:{shipment_id}:{best['vehicle_id']}"
    proposal = {
        "action_type": "REASSIGN_SHIPMENT",
        "shipment_id": shipment_id,
        "vehicle_id": best["vehicle_id"],
        "plate_number": best.get("plate_number"),
        "driver_id": best["driver_id"],
        "driver_name": best.get("driver_name"),
        "reason": "Delayed shipment mitigation using available backup vehicle within capacity",
    }

    # Node 4: Pause at Human-in-the-Loop Approval Gate
    state.current_node = "AWAITING_APPROVAL"
    state.status = "AWAITING_APPROVAL"
    state.proposed_action = proposal
    state.approval_id = approval_id
    state.idempotency_key = idem_key
    state.final_summary = (
        f"Proposed reassigning {ship['tracking_number']} to {best.get('plate_number')} / {best.get('driver_name')}. "
        "Awaiting authorized dispatcher approval."
    )

    store.approvals[approval_id] = {
        "approval_id": approval_id,
        "execution_id": exec_id,
        "tenant_id": tenant_id,
        "decision": "PENDING",
        "proposed_action": proposal,
        "idempotency_key": idem_key,
    }
    store.executions[exec_id] = state
    return state


def decide_approval(
    store: AgentStore,
    tenant_id: str,
    approval_id: str,
    decider_id: str,
    decider_role: str,
    decision: Literal["APPROVED", "REJECTED"],
    notes: Optional[str] = None,
) -> Dict[str, Any]:
    if decider_role not in ("DISPATCHER", "FLEET_ADMIN"):
        raise PermissionError(f"Role {decider_role} cannot approve or reject dispatch actions")

    rec = store.approvals.get(approval_id)
    if not rec or rec["tenant_id"] != tenant_id:
        raise KeyError("Approval record not found in tenant")

    idem_key = rec["idempotency_key"]
    if idem_key in store.executed_idempotency_keys and rec["decision"] != "PENDING":
        # Idempotent replay protection
        return {**store.executed_idempotency_keys[idem_key], "idempotent_replay": True}

    exec_state = store.executions[rec["execution_id"]]
    rec["decision"] = decision
    rec["decided_by"] = decider_id
    rec["notes"] = notes

    if decision == "REJECTED":
        exec_state.status = "REJECTED"
        exec_state.current_node = "REJECTED"
        exec_state.final_summary = f"Proposal rejected by {decider_role}. Reason: {notes or 'No reason provided'}."
        res = {"approval_id": approval_id, "decision": "REJECTED", "execution_status": exec_state.status}
        store.executed_idempotency_keys[idem_key] = res
        return res

    exec_state.status = "COMPLETED"
    exec_state.current_node = "COMPLETED"
    exec_state.final_summary = (
        f"Approved by {decider_role} and executed idempotently (key={idem_key})."
    )
    res = {
        "approval_id": approval_id,
        "decision": "APPROVED",
        "execution_status": exec_state.status,
        "idempotency_key": idem_key,
        "proposed_action": rec["proposed_action"],
    }
    store.executed_idempotency_keys[idem_key] = res
    return res
