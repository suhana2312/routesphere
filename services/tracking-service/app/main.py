import os
from datetime import datetime, timezone
from fastapi import FastAPI, Header, HTTPException
from app.services.ingestion import (
    GpsEventInput,
    InMemoryTrackingRepository,
    PostgresTrackingRepository,
    STALE_THRESHOLD_SECONDS,
    TrackingRepository,
    ingest_gps_event,
)

app = FastAPI(title="RouteSphere FastAPI Tracking Service", version="1.0.0")


def get_repo() -> TrackingRepository:
    db_url = os.getenv("DATABASE_URL")
    if db_url and os.getenv("TRACKING_USE_MEMORY", "false").lower() != "true":
        return PostgresTrackingRepository(db_url)
    return _memory_repo


_memory_repo = InMemoryTrackingRepository()


@app.get("/")
def root():
    return {"service": "routesphere-tracking-service", "status": "ok", "docs": "/docs", "health": "/health", "ready": "/ready"}


@app.get("/health")
def health():
    return {"status": "ok", "service": "routesphere-tracking-service"}


@app.get("/ready")
def ready():
    return {"status": "ready"}


@app.post("/api/v1/tracking/events")
def post_event(event: GpsEventInput, x_tenant_id: str | None = Header(default=None)):
    if x_tenant_id and event.tenant_id != x_tenant_id:
        raise HTTPException(status_code=403, detail="Tenant mismatch")
    repo = get_repo()
    result = ingest_gps_event(repo, event)
    if result.status == "QUARANTINED":
        return {"success": False, "data": result.model_dump(mode="json")}
    return {"success": True, "data": result.model_dump(mode="json")}


@app.get("/api/v1/tracking/vehicles/{vehicle_id}/latest")
def get_latest(vehicle_id: str, x_tenant_id: str = Header(...)):
    repo = get_repo()
    pos = repo.get_latest_position(x_tenant_id, vehicle_id)
    if not pos:
        raise HTTPException(status_code=404, detail="No position recorded for vehicle")
    ev_ts = pos["event_timestamp"]
    if isinstance(ev_ts, str):
        ev_ts = datetime.fromisoformat(ev_ts)
    age_sec = (datetime.now(timezone.utc) - ev_ts.astimezone(timezone.utc)).total_seconds()
    return {
        "success": True,
        "data": {
            **pos,
            "data_freshness_seconds": round(age_sec, 1),
            "stale_warning": age_sec > STALE_THRESHOLD_SECONDS,
            "estimation_note": "Simulated GPS & ETA; not live traffic.",
        },
    }


@app.get("/api/v1/tracking/vehicles/{vehicle_id}/history")
def get_history(vehicle_id: str, limit: int = 100, x_tenant_id: str = Header(...)):
    repo = get_repo()
    rows = repo.get_history(x_tenant_id, vehicle_id, limit=min(limit, 500))
    return {"success": True, "data": {"items": rows}}


@app.post("/api/v1/tracking/vehicles/{vehicle_id}/rebuild-projection")
def rebuild_projection(vehicle_id: str, x_tenant_id: str = Header(...)):
    repo = get_repo()
    proj = repo.rebuild_projection(x_tenant_id, vehicle_id)
    return {"success": True, "data": {"latest_position": proj}}


@app.get("/api/v1/tracking/fleet/summary")
def fleet_summary(x_tenant_id: str = Header(...)):
    repo = get_repo()
    return {"success": True, "data": repo.get_fleet_summary(x_tenant_id)}
