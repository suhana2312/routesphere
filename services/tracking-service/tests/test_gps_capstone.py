from datetime import datetime, timezone
from fastapi.testclient import TestClient
from app.main import app
from app.services.ingestion import (
    GpsEventInput,
    InMemoryTrackingRepository,
    ingest_gps_event,
)

TENANT_A = "11111111-1111-1111-1111-111111111111"
TENANT_B = "22222222-2222-2222-2222-222222222222"
VEH_1 = "66666666-0001-0001-0001-000000000001"


def test_mandatory_capstone_scenario():
    """
    Mandatory Demonstration Scenario:
    Event A (10:00, Point A) -> Event B (10:05, Point B) ->
    Late Event C (10:02, Point C) -> Duplicate Event D (Event B).
    """
    repo = InMemoryTrackingRepository({VEH_1: TENANT_A})

    ev_a = GpsEventInput(
        event_id="evt-a",
        tenant_id=TENANT_A,
        vehicle_id=VEH_1,
        latitude=41.8781,
        longitude=-87.6298,
        event_timestamp=datetime(2026, 12, 23, 10, 0, tzinfo=timezone.utc),
    )
    ev_b = GpsEventInput(
        event_id="evt-b",
        tenant_id=TENANT_A,
        vehicle_id=VEH_1,
        latitude=41.8820,
        longitude=-87.6270,
        event_timestamp=datetime(2026, 12, 23, 10, 5, tzinfo=timezone.utc),
    )
    ev_c = GpsEventInput(
        event_id="evt-c",
        tenant_id=TENANT_A,
        vehicle_id=VEH_1,
        latitude=41.8800,
        longitude=-87.6285,
        event_timestamp=datetime(2026, 12, 23, 10, 2, tzinfo=timezone.utc),
    )
    ev_d = ev_b.model_copy()

    res_a = ingest_gps_event(repo, ev_a)
    res_b = ingest_gps_event(repo, ev_b)
    res_c = ingest_gps_event(repo, ev_c)
    res_d = ingest_gps_event(repo, ev_d)

    assert res_a.status == "ACCEPTED"
    assert res_b.status == "ACCEPTED"
    assert res_c.status == "ACCEPTED_LATE_HISTORY_ONLY"
    assert res_c.latest_position_updated is False
    assert res_d.status == "DUPLICATE_IGNORED"
    assert res_d.latest_position_updated is False

    # History preserves A, B, C without duplicate D
    history = repo.get_history(TENANT_A, VEH_1)
    assert len(history) == 3
    assert {h["event_id"] for h in history} == {"evt-a", "evt-b", "evt-c"}

    # Latest position remains Point B at 10:05 AM
    latest = repo.get_latest_position(TENANT_A, VEH_1)
    assert latest is not None
    assert latest["last_event_id"] == "evt-b"
    assert latest["latitude"] == 41.8820


def test_equal_timestamp_deterministic_tie_breaker_and_rebuild():
    repo = InMemoryTrackingRepository({VEH_1: TENANT_A})
    ts = datetime(2026, 12, 23, 11, 0, tzinfo=timezone.utc)

    ingest_gps_event(
        repo,
        GpsEventInput(event_id="evt-002", tenant_id=TENANT_A, vehicle_id=VEH_1, latitude=41.88, longitude=-87.62, event_timestamp=ts),
    )
    res_tie = ingest_gps_event(
        repo,
        GpsEventInput(event_id="evt-001", tenant_id=TENANT_A, vehicle_id=VEH_1, latitude=41.89, longitude=-87.63, event_timestamp=ts),
    )
    assert res_tie.latest_position_updated is False
    assert repo.get_latest_position(TENANT_A, VEH_1)["last_event_id"] == "evt-002"

    # Corrupt projection and verify rebuild recovers exact latest
    repo.latest.pop(VEH_1)
    rebuilt = repo.rebuild_projection(TENANT_A, VEH_1)
    assert rebuilt is not None
    assert rebuilt["last_event_id"] == "evt-002"


def test_conflicting_duplicate_implausible_jump_and_unauthorized():
    repo = InMemoryTrackingRepository({VEH_1: TENANT_A})
    t0 = datetime(2026, 12, 23, 12, 0, tzinfo=timezone.utc)
    ingest_gps_event(
        repo,
        GpsEventInput(event_id="evt-1", tenant_id=TENANT_A, vehicle_id=VEH_1, latitude=41.88, longitude=-87.62, event_timestamp=t0),
    )

    # Conflicting duplicate event_id
    conflict = ingest_gps_event(
        repo,
        GpsEventInput(event_id="evt-1", tenant_id=TENANT_A, vehicle_id=VEH_1, latitude=42.50, longitude=-88.00, event_timestamp=t0),
    )
    assert conflict.status == "QUARANTINED"

    # Physically implausible jump (Chicago to New York in 10 seconds)
    jump = ingest_gps_event(
        repo,
        GpsEventInput(
            event_id="evt-jump",
            tenant_id=TENANT_A,
            vehicle_id=VEH_1,
            latitude=40.7128,
            longitude=-74.0060,
            event_timestamp=datetime(2026, 12, 23, 12, 0, 10, tzinfo=timezone.utc),
        ),
    )
    assert jump.status == "QUARANTINED"

    # Unauthorized tenant
    unauth = ingest_gps_event(
        repo,
        GpsEventInput(event_id="evt-unauth", tenant_id=TENANT_B, vehicle_id=VEH_1, latitude=41.88, longitude=-87.62, event_timestamp=t0),
    )
    assert unauth.status == "QUARANTINED"
    assert len(repo.quarantined) == 3


def test_fastapi_invalid_coordinates_rejected():
    client = TestClient(app)
    resp = client.post(
        "/api/v1/tracking/events",
        json={
            "event_id": "bad-coords",
            "tenant_id": TENANT_A,
            "vehicle_id": VEH_1,
            "latitude": 145.0,
            "longitude": -87.62,
            "event_timestamp": "2026-12-23T12:00:00Z",
        },
    )
    assert resp.status_code == 422
