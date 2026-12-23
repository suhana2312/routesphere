from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient
from app.main import app
from app.optimizer import DepotInput, OptimizeRouteRequest, StopInput, optimize_route


def test_valid_route_and_2opt_improvement():
    now = datetime(2026, 12, 23, 8, 0, tzinfo=timezone.utc)
    # Intentionally zig-zagged input order so 2-opt improves over baseline
    stops = [
        StopInput(stop_id="S1", shipment_id="SH1", stop_type="DELIVERY", address="A", latitude=41.88, longitude=-87.63, weight_kg=100, volume_m3=1, window_start=now, window_end=now + timedelta(hours=6)),
        StopInput(stop_id="S2", shipment_id="SH2", stop_type="DELIVERY", address="B", latitude=42.05, longitude=-87.70, weight_kg=100, volume_m3=1, window_start=now, window_end=now + timedelta(hours=6)),
        StopInput(stop_id="S3", shipment_id="SH3", stop_type="DELIVERY", address="C", latitude=41.89, longitude=-87.64, weight_kg=100, volume_m3=1, window_start=now, window_end=now + timedelta(hours=6)),
        StopInput(stop_id="S4", shipment_id="SH4", stop_type="DELIVERY", address="D", latitude=42.04, longitude=-87.69, weight_kg=100, volume_m3=1, window_start=now, window_end=now + timedelta(hours=6)),
    ]
    res = optimize_route(
        OptimizeRouteRequest(
            depot=DepotInput(latitude=41.8781, longitude=-87.6298, departure_time=now),
            vehicle_max_weight_kg=1000,
            vehicle_max_volume_m3=10,
            stops=stops,
        )
    )
    assert res.feasible is True
    assert len(res.ordered_stops) == 4
    assert res.total_distance_km <= res.baseline_distance_km


def test_capacity_violation_reports_infeasible_stop():
    now = datetime(2026, 12, 23, 8, 0, tzinfo=timezone.utc)
    stops = [
        StopInput(stop_id="S1", shipment_id="SH1", stop_type="DELIVERY", address="A", latitude=41.88, longitude=-87.63, weight_kg=600, volume_m3=2, window_start=now, window_end=now + timedelta(hours=6)),
        StopInput(stop_id="S2", shipment_id="SH2", stop_type="DELIVERY", address="B", latitude=41.90, longitude=-87.65, weight_kg=600, volume_m3=2, window_start=now, window_end=now + timedelta(hours=6)),
    ]
    res = optimize_route(
        OptimizeRouteRequest(
            depot=DepotInput(latitude=41.8781, longitude=-87.6298, departure_time=now),
            vehicle_max_weight_kg=800,
            vehicle_max_volume_m3=10,
            stops=stops,
        )
    )
    assert res.feasible is False
    assert len(res.infeasible_stops) == 1
    assert res.infeasible_stops[0].reason_code == "CAPACITY_EXCEEDED"


def test_pickup_before_delivery_precedence():
    now = datetime(2026, 12, 23, 8, 0, tzinfo=timezone.utc)
    stops = [
        StopInput(stop_id="DEL-1", shipment_id="SH1", stop_type="DELIVERY", address="Dest", latitude=41.88, longitude=-87.63, weight_kg=100, volume_m3=1, window_start=now, window_end=now + timedelta(hours=6)),
        StopInput(stop_id="PKP-1", shipment_id="SH1", stop_type="PICKUP", address="Origin", latitude=41.95, longitude=-87.68, weight_kg=100, volume_m3=1, window_start=now, window_end=now + timedelta(hours=6)),
    ]
    res = optimize_route(
        OptimizeRouteRequest(
            depot=DepotInput(latitude=41.8781, longitude=-87.6298, departure_time=now),
            vehicle_max_weight_kg=1000,
            vehicle_max_volume_m3=10,
            stops=stops,
        )
    )
    assert res.feasible is True
    assert [s.stop_id for s in res.ordered_stops] == ["PKP-1", "DEL-1"]


def test_benchmark_endpoint():
    client = TestClient(app)
    resp = client.get("/api/v1/routes/benchmark")
    assert resp.status_code == 200
    assert resp.json()["stops_count"] == 12
