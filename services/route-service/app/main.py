import time
from datetime import datetime, timedelta, timezone
from fastapi import FastAPI
from app.optimizer import DepotInput, OptimizeRouteRequest, StopInput, optimize_route

app = FastAPI(title="RouteSphere Route Optimization Service", version="1.0.0")


@app.get("/")
def root():
    return {"service": "routesphere-route-service", "status": "ok", "docs": "/docs", "health": "/health", "ready": "/ready"}


@app.get("/health")
def health():
    return {"status": "ok", "service": "routesphere-route-service"}


@app.get("/ready")
def ready():
    return {"status": "ready"}


@app.post("/api/v1/routes/optimize")
def optimize(req: OptimizeRouteRequest):
    result = optimize_route(req)
    return {"success": True, "data": result.model_dump(mode="json")}


@app.get("/api/v1/routes/benchmark")
def benchmark():
    now = datetime(2026, 12, 23, 9, 0, tzinfo=timezone.utc)
    stops = [
        StopInput(
            stop_id=f"S-{i}",
            shipment_id=f"SHP-{i}",
            stop_type="DELIVERY",
            address=f"Stop {i}",
            latitude=41.85 + (i % 5) * 0.03,
            longitude=-87.65 + ((i * 3) % 5) * 0.03,
            weight_kg=50,
            volume_m3=0.5,
            window_start=now,
            window_end=now + timedelta(hours=8),
        )
        for i in range(12)
    ]
    req = OptimizeRouteRequest(
        depot=DepotInput(latitude=41.8781, longitude=-87.6298, departure_time=now),
        vehicle_max_weight_kg=2000,
        vehicle_max_volume_m3=20,
        stops=stops,
    )
    t0 = time.perf_counter()
    res = optimize_route(req)
    elapsed_ms = round((time.perf_counter() - t0) * 1000, 3)
    return {
        "stops_count": len(stops),
        "elapsed_ms": elapsed_ms,
        "baseline_distance_km": res.baseline_distance_km,
        "optimized_distance_km": res.total_distance_km,
        "distance_saved_km": res.distance_saved_km,
    }
