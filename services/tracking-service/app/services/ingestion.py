from __future__ import annotations

import hashlib
import json
import math
import os
from datetime import datetime, timezone
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field, field_validator

MAX_PLAUSIBLE_SPEED_KMH = 180.0
STALE_THRESHOLD_SECONDS = 900  # 15 minutes
DEFAULT_ETA_SPEED_KMH = 45.0


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


class GpsEventInput(BaseModel):
    event_id: str = Field(..., min_length=3, max_length=128)
    tenant_id: str = Field(..., min_length=3)
    vehicle_id: str = Field(..., min_length=3)
    assignment_id: Optional[str] = None
    shipment_id: Optional[str] = None
    latitude: float
    longitude: float
    speed_kmh: Optional[float] = Field(default=None, ge=0)
    heading_deg: Optional[float] = Field(default=None, ge=0, le=360)
    accuracy_m: Optional[float] = Field(default=None, ge=0)
    sequence_num: Optional[int] = None
    event_timestamp: datetime
    is_simulated: bool = True
    destination_lat: Optional[float] = Field(default=None, ge=-90, le=90)
    destination_lng: Optional[float] = Field(default=None, ge=-180, le=180)

    @field_validator("latitude")
    @classmethod
    def check_lat(cls, v: float) -> float:
        if not math.isfinite(v) or v < -90 or v > 90:
            raise ValueError("latitude must be a finite number between -90 and 90")
        return v

    @field_validator("longitude")
    @classmethod
    def check_lng(cls, v: float) -> float:
        if not math.isfinite(v) or v < -180 or v > 180:
            raise ValueError("longitude must be a finite number between -180 and 180")
        return v

    def payload_hash(self) -> str:
        canonical = json.dumps(
            {
                "vehicle_id": self.vehicle_id,
                "latitude": round(self.latitude, 6),
                "longitude": round(self.longitude, 6),
                "event_timestamp": self.event_timestamp.astimezone(timezone.utc).isoformat(),
            },
            sort_keys=True,
        )
        return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


class IngestResult(BaseModel):
    status: Literal["ACCEPTED", "ACCEPTED_LATE_HISTORY_ONLY", "DUPLICATE_IGNORED", "QUARANTINED"]
    event_id: str
    vehicle_id: str
    latest_position_updated: bool
    reason: Optional[str] = None
    latest_position: Optional[Dict[str, Any]] = None


class TrackingRepository:
    def vehicle_belongs_to_tenant(self, tenant_id: str, vehicle_id: str) -> bool:
        raise NotImplementedError

    def get_existing_event(self, tenant_id: str, event_id: str) -> Optional[Dict[str, Any]]:
        raise NotImplementedError

    def get_latest_position(self, tenant_id: str, vehicle_id: str) -> Optional[Dict[str, Any]]:
        raise NotImplementedError

    def get_previous_accepted_event(self, tenant_id: str, vehicle_id: str, before_ts: datetime) -> Optional[Dict[str, Any]]:
        raise NotImplementedError

    def insert_quarantine(self, tenant_id: Optional[str], event_id: Optional[str], vehicle_id: Optional[str], reason: str, raw_payload: Dict[str, Any]) -> None:
        raise NotImplementedError

    def insert_accepted_and_maybe_project(
        self,
        event: GpsEventInput,
        received_at: datetime,
        payload_hash: str,
        update_projection: bool,
        eta_info: Dict[str, Any],
    ) -> Dict[str, Any]:
        raise NotImplementedError

    def get_history(self, tenant_id: str, vehicle_id: str, limit: int = 100) -> List[Dict[str, Any]]:
        raise NotImplementedError

    def rebuild_projection(self, tenant_id: str, vehicle_id: str) -> Optional[Dict[str, Any]]:
        raise NotImplementedError

    def get_fleet_summary(self, tenant_id: str) -> Dict[str, Any]:
        raise NotImplementedError


class InMemoryTrackingRepository(TrackingRepository):
    def __init__(self, authorized_vehicles: Optional[Dict[str, str]] = None):
        # vehicle_id -> tenant_id
        self.authorized_vehicles = authorized_vehicles or {}
        self.events: List[Dict[str, Any]] = []
        self.quarantined: List[Dict[str, Any]] = []
        self.latest: Dict[str, Dict[str, Any]] = {}

    def authorize_vehicle(self, tenant_id: str, vehicle_id: str) -> None:
        self.authorized_vehicles[vehicle_id] = tenant_id

    def vehicle_belongs_to_tenant(self, tenant_id: str, vehicle_id: str) -> bool:
        return self.authorized_vehicles.get(vehicle_id) == tenant_id

    def get_existing_event(self, tenant_id: str, event_id: str) -> Optional[Dict[str, Any]]:
        for ev in self.events:
            if ev["tenant_id"] == tenant_id and ev["event_id"] == event_id:
                return ev
        return None

    def get_latest_position(self, tenant_id: str, vehicle_id: str) -> Optional[Dict[str, Any]]:
        pos = self.latest.get(vehicle_id)
        if pos and pos["tenant_id"] == tenant_id:
            return pos
        return None

    def get_previous_accepted_event(self, tenant_id: str, vehicle_id: str, before_ts: datetime) -> Optional[Dict[str, Any]]:
        candidates = [
            e
            for e in self.events
            if e["tenant_id"] == tenant_id and e["vehicle_id"] == vehicle_id and e["event_timestamp"] <= before_ts
        ]
        if not candidates:
            return None
        candidates.sort(key=lambda e: (e["event_timestamp"], e["event_id"]), reverse=True)
        return candidates[0]

    def insert_quarantine(self, tenant_id: Optional[str], event_id: Optional[str], vehicle_id: Optional[str], reason: str, raw_payload: Dict[str, Any]) -> None:
        self.quarantined.append(
            {
                "tenant_id": tenant_id,
                "event_id": event_id,
                "vehicle_id": vehicle_id,
                "reason": reason,
                "raw_payload": raw_payload,
                "received_at": datetime.now(timezone.utc),
            }
        )

    def insert_accepted_and_maybe_project(
        self,
        event: GpsEventInput,
        received_at: datetime,
        payload_hash: str,
        update_projection: bool,
        eta_info: Dict[str, Any],
    ) -> Dict[str, Any]:
        row = {
            "tenant_id": event.tenant_id,
            "event_id": event.event_id,
            "vehicle_id": event.vehicle_id,
            "assignment_id": event.assignment_id,
            "shipment_id": event.shipment_id,
            "latitude": event.latitude,
            "longitude": event.longitude,
            "speed_kmh": event.speed_kmh,
            "heading_deg": event.heading_deg,
            "accuracy_m": event.accuracy_m,
            "sequence_num": event.sequence_num,
            "event_timestamp": event.event_timestamp.astimezone(timezone.utc),
            "received_at": received_at,
            "is_simulated": event.is_simulated,
            "payload_hash": payload_hash,
        }
        self.events.append(row)

        if update_projection or event.vehicle_id not in self.latest:
            proj = {
                "vehicle_id": event.vehicle_id,
                "tenant_id": event.tenant_id,
                "last_event_id": event.event_id,
                "shipment_id": event.shipment_id,
                "latitude": event.latitude,
                "longitude": event.longitude,
                "speed_kmh": event.speed_kmh,
                "heading_deg": event.heading_deg,
                "event_timestamp": row["event_timestamp"],
                "received_at": received_at,
                "remaining_distance_km": eta_info.get("remaining_distance_km"),
                "eta_minutes": eta_info.get("eta_minutes"),
                "eta_calculated_at": eta_info.get("eta_calculated_at"),
                "is_simulated": event.is_simulated,
            }
            self.latest[event.vehicle_id] = proj
            return proj
        return self.latest[event.vehicle_id]

    def get_history(self, tenant_id: str, vehicle_id: str, limit: int = 100) -> List[Dict[str, Any]]:
        rows = [e for e in self.events if e["tenant_id"] == tenant_id and e["vehicle_id"] == vehicle_id]
        rows.sort(key=lambda e: (e["event_timestamp"], e["event_id"]), reverse=True)
        return rows[:limit]

    def rebuild_projection(self, tenant_id: str, vehicle_id: str) -> Optional[Dict[str, Any]]:
        history = self.get_history(tenant_id, vehicle_id, limit=1)
        if not history:
            self.latest.pop(vehicle_id, None)
            return None
        top = history[0]
        proj = {
            "vehicle_id": vehicle_id,
            "tenant_id": tenant_id,
            "last_event_id": top["event_id"],
            "shipment_id": top.get("shipment_id"),
            "latitude": top["latitude"],
            "longitude": top["longitude"],
            "speed_kmh": top.get("speed_kmh"),
            "heading_deg": top.get("heading_deg"),
            "event_timestamp": top["event_timestamp"],
            "received_at": top["received_at"],
            "is_simulated": top["is_simulated"],
        }
        self.latest[vehicle_id] = proj
        return proj

    def get_fleet_summary(self, tenant_id: str) -> Dict[str, Any]:
        positions = [p for p in self.latest.values() if p["tenant_id"] == tenant_id]
        now = datetime.now(timezone.utc)
        stale_count = sum(
            1 for p in positions if (now - p["event_timestamp"]).total_seconds() > STALE_THRESHOLD_SECONDS
        )
        return {
            "tracked_vehicles": len(positions),
            "stale_vehicles": stale_count,
            "total_accepted_events": sum(1 for e in self.events if e["tenant_id"] == tenant_id),
            "total_quarantined_events": sum(1 for q in self.quarantined if q["tenant_id"] == tenant_id),
        }


class PostgresTrackingRepository(TrackingRepository):
    def __init__(self, database_url: str):
        import psycopg
        from psycopg.rows import dict_row

        self._psycopg = psycopg
        self._dict_row = dict_row
        self.database_url = database_url

    def _conn(self):
        return self._psycopg.connect(self.database_url, row_factory=self._dict_row)

    def vehicle_belongs_to_tenant(self, tenant_id: str, vehicle_id: str) -> bool:
        with self._conn() as conn, conn.cursor() as cur:
            cur.execute("SELECT 1 FROM vehicles WHERE id = %s AND tenant_id = %s", (vehicle_id, tenant_id))
            return cur.fetchone() is not None

    def get_existing_event(self, tenant_id: str, event_id: str) -> Optional[Dict[str, Any]]:
        with self._conn() as conn, conn.cursor() as cur:
            cur.execute("SELECT * FROM gps_events WHERE tenant_id = %s AND event_id = %s", (tenant_id, event_id))
            return cur.fetchone()

    def get_latest_position(self, tenant_id: str, vehicle_id: str) -> Optional[Dict[str, Any]]:
        with self._conn() as conn, conn.cursor() as cur:
            cur.execute(
                "SELECT * FROM latest_vehicle_positions WHERE tenant_id = %s AND vehicle_id = %s",
                (tenant_id, vehicle_id),
            )
            return cur.fetchone()

    def get_previous_accepted_event(self, tenant_id: str, vehicle_id: str, before_ts: datetime) -> Optional[Dict[str, Any]]:
        with self._conn() as conn, conn.cursor() as cur:
            cur.execute(
                """SELECT * FROM gps_events
                   WHERE tenant_id = %s AND vehicle_id = %s AND event_timestamp <= %s
                   ORDER BY event_timestamp DESC, event_id DESC LIMIT 1""",
                (tenant_id, vehicle_id, before_ts),
            )
            return cur.fetchone()

    def insert_quarantine(self, tenant_id: Optional[str], event_id: Optional[str], vehicle_id: Optional[str], reason: str, raw_payload: Dict[str, Any]) -> None:
        with self._conn() as conn, conn.cursor() as cur:
            cur.execute(
                """INSERT INTO gps_quarantined_events (tenant_id, event_id, vehicle_id, reason, raw_payload)
                   VALUES (%s, %s, %s, %s, %s::jsonb)""",
                (tenant_id, event_id, vehicle_id, reason, json.dumps(raw_payload, default=str)),
            )
            conn.commit()

    def insert_accepted_and_maybe_project(
        self,
        event: GpsEventInput,
        received_at: datetime,
        payload_hash: str,
        update_projection: bool,
        eta_info: Dict[str, Any],
    ) -> Dict[str, Any]:
        with self._conn() as conn, conn.cursor() as cur:
            cur.execute(
                """INSERT INTO gps_events (
                     tenant_id, event_id, vehicle_id, assignment_id, shipment_id,
                     latitude, longitude, speed_kmh, heading_deg, accuracy_m, sequence_num,
                     event_timestamp, received_at, is_simulated, payload_hash
                   ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                (
                    event.tenant_id,
                    event.event_id,
                    event.vehicle_id,
                    event.assignment_id,
                    event.shipment_id,
                    event.latitude,
                    event.longitude,
                    event.speed_kmh,
                    event.heading_deg,
                    event.accuracy_m,
                    event.sequence_num,
                    event.event_timestamp.astimezone(timezone.utc),
                    received_at,
                    event.is_simulated,
                    payload_hash,
                ),
            )

            if update_projection:
                cur.execute(
                    """INSERT INTO latest_vehicle_positions (
                         vehicle_id, tenant_id, last_event_id, shipment_id, latitude, longitude,
                         speed_kmh, heading_deg, event_timestamp, received_at,
                         remaining_distance_km, eta_minutes, eta_calculated_at, is_simulated, updated_at
                       ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,NOW())
                       ON CONFLICT (vehicle_id) DO UPDATE SET
                         last_event_id = EXCLUDED.last_event_id,
                         shipment_id = COALESCE(EXCLUDED.shipment_id, latest_vehicle_positions.shipment_id),
                         latitude = EXCLUDED.latitude,
                         longitude = EXCLUDED.longitude,
                         speed_kmh = EXCLUDED.speed_kmh,
                         heading_deg = EXCLUDED.heading_deg,
                         event_timestamp = EXCLUDED.event_timestamp,
                         received_at = EXCLUDED.received_at,
                         remaining_distance_km = EXCLUDED.remaining_distance_km,
                         eta_minutes = EXCLUDED.eta_minutes,
                         eta_calculated_at = EXCLUDED.eta_calculated_at,
                         is_simulated = EXCLUDED.is_simulated,
                         updated_at = NOW()
                       WHERE (latest_vehicle_positions.event_timestamp, latest_vehicle_positions.last_event_id)
                             < (EXCLUDED.event_timestamp, EXCLUDED.last_event_id)""",
                    (
                        event.vehicle_id,
                        event.tenant_id,
                        event.event_id,
                        event.shipment_id,
                        event.latitude,
                        event.longitude,
                        event.speed_kmh,
                        event.heading_deg,
                        event.event_timestamp.astimezone(timezone.utc),
                        received_at,
                        eta_info.get("remaining_distance_km"),
                        eta_info.get("eta_minutes"),
                        eta_info.get("eta_calculated_at"),
                        event.is_simulated,
                    ),
                )
            conn.commit()
            cur.execute("SELECT * FROM latest_vehicle_positions WHERE vehicle_id = %s", (event.vehicle_id,))
            return cur.fetchone() or {}

    def get_history(self, tenant_id: str, vehicle_id: str, limit: int = 100) -> List[Dict[str, Any]]:
        with self._conn() as conn, conn.cursor() as cur:
            cur.execute(
                """SELECT * FROM gps_events WHERE tenant_id = %s AND vehicle_id = %s
                   ORDER BY event_timestamp DESC, event_id DESC LIMIT %s""",
                (tenant_id, vehicle_id, limit),
            )
            return cur.fetchall()

    def rebuild_projection(self, tenant_id: str, vehicle_id: str) -> Optional[Dict[str, Any]]:
        with self._conn() as conn, conn.cursor() as cur:
            cur.execute(
                """SELECT * FROM gps_events WHERE tenant_id = %s AND vehicle_id = %s
                   ORDER BY event_timestamp DESC, event_id DESC LIMIT 1""",
                (tenant_id, vehicle_id),
            )
            top = cur.fetchone()
            if not top:
                cur.execute("DELETE FROM latest_vehicle_positions WHERE tenant_id = %s AND vehicle_id = %s", (tenant_id, vehicle_id))
                conn.commit()
                return None

            cur.execute(
                """INSERT INTO latest_vehicle_positions (
                     vehicle_id, tenant_id, last_event_id, shipment_id, latitude, longitude,
                     speed_kmh, heading_deg, event_timestamp, received_at, is_simulated, updated_at
                   ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,NOW())
                   ON CONFLICT (vehicle_id) DO UPDATE SET
                     last_event_id = EXCLUDED.last_event_id,
                     shipment_id = EXCLUDED.shipment_id,
                     latitude = EXCLUDED.latitude,
                     longitude = EXCLUDED.longitude,
                     speed_kmh = EXCLUDED.speed_kmh,
                     heading_deg = EXCLUDED.heading_deg,
                     event_timestamp = EXCLUDED.event_timestamp,
                     received_at = EXCLUDED.received_at,
                     is_simulated = EXCLUDED.is_simulated,
                     updated_at = NOW()""",
                (
                    vehicle_id,
                    tenant_id,
                    top["event_id"],
                    top.get("shipment_id"),
                    top["latitude"],
                    top["longitude"],
                    top.get("speed_kmh"),
                    top.get("heading_deg"),
                    top["event_timestamp"],
                    top["received_at"],
                    top["is_simulated"],
                ),
            )
            conn.commit()
            cur.execute("SELECT * FROM latest_vehicle_positions WHERE vehicle_id = %s", (vehicle_id,))
            return cur.fetchone()

    def get_fleet_summary(self, tenant_id: str) -> Dict[str, Any]:
        with self._conn() as conn, conn.cursor() as cur:
            cur.execute(
                """SELECT
                     COUNT(*)::int AS tracked_vehicles,
                     COUNT(*) FILTER (WHERE event_timestamp < NOW() - INTERVAL '15 minutes')::int AS stale_vehicles
                   FROM latest_vehicle_positions WHERE tenant_id = %s""",
                (tenant_id,),
            )
            pos = cur.fetchone() or {"tracked_vehicles": 0, "stale_vehicles": 0}
            cur.execute("SELECT COUNT(*)::int AS total FROM gps_events WHERE tenant_id = %s", (tenant_id,))
            ev_count = cur.fetchone()["total"]
            cur.execute("SELECT COUNT(*)::int AS total FROM gps_quarantined_events WHERE tenant_id = %s", (tenant_id,))
            q_count = cur.fetchone()["total"]
            return {
                **pos,
                "total_accepted_events": ev_count,
                "total_quarantined_events": q_count,
            }


def compute_eta(event: GpsEventInput) -> Dict[str, Any]:
    now = datetime.now(timezone.utc)
    if event.destination_lat is not None and event.destination_lng is not None:
        dist_km = round(haversine_km(event.latitude, event.longitude, event.destination_lat, event.destination_lng) * 1.25, 3)
        speed = event.speed_kmh if (event.speed_kmh and event.speed_kmh > 5.0) else DEFAULT_ETA_SPEED_KMH
        eta_min = round((dist_km / speed) * 60.0, 1)
        return {
            "remaining_distance_km": dist_km,
            "eta_minutes": eta_min,
            "eta_calculated_at": now,
            "estimation_note": "Simulated ETA using Haversine*1.25 road factor; not live traffic.",
        }
    return {"remaining_distance_km": None, "eta_minutes": None, "eta_calculated_at": now}


def ingest_gps_event(repo: TrackingRepository, event: GpsEventInput) -> IngestResult:
    received_at = datetime.now(timezone.utc)
    p_hash = event.payload_hash()

    # 1. Vehicle/Tenant Authorization
    if not repo.vehicle_belongs_to_tenant(event.tenant_id, event.vehicle_id):
        repo.insert_quarantine(
            event.tenant_id,
            event.event_id,
            event.vehicle_id,
            "UNAUTHORIZED_VEHICLE_OR_TENANT",
            event.model_dump(mode="json"),
        )
        return IngestResult(
            status="QUARANTINED",
            event_id=event.event_id,
            vehicle_id=event.vehicle_id,
            latest_position_updated=False,
            reason="Vehicle is not authorized for this tenant",
        )

    # 2. Idempotency & Conflict Check
    existing = repo.get_existing_event(event.tenant_id, event.event_id)
    if existing:
        if existing["payload_hash"] == p_hash:
            latest = repo.get_latest_position(event.tenant_id, event.vehicle_id)
            return IngestResult(
                status="DUPLICATE_IGNORED",
                event_id=event.event_id,
                vehicle_id=event.vehicle_id,
                latest_position_updated=False,
                reason="Duplicate event_id with identical payload ignored idempotently",
                latest_position=latest,
            )
        repo.insert_quarantine(
            event.tenant_id,
            event.event_id,
            event.vehicle_id,
            "CONFLICTING_DUPLICATE_EVENT_ID",
            event.model_dump(mode="json"),
        )
        return IngestResult(
            status="QUARANTINED",
            event_id=event.event_id,
            vehicle_id=event.vehicle_id,
            latest_position_updated=False,
            reason="Conflicting payload for already-seen event_id",
        )

    # 3. Physically implausible jump check
    ev_ts = event.event_timestamp.astimezone(timezone.utc)
    prev = repo.get_previous_accepted_event(event.tenant_id, event.vehicle_id, ev_ts)
    if prev:
        prev_ts = prev["event_timestamp"].astimezone(timezone.utc) if isinstance(prev["event_timestamp"], datetime) else datetime.fromisoformat(str(prev["event_timestamp"]))
        dt_hours = abs((ev_ts - prev_ts).total_seconds()) / 3600.0
        dist_km = haversine_km(prev["latitude"], prev["longitude"], event.latitude, event.longitude)
        if dt_hours > 0 and (dist_km / dt_hours) > MAX_PLAUSIBLE_SPEED_KMH and dist_km > 2.0:
            repo.insert_quarantine(
                event.tenant_id,
                event.event_id,
                event.vehicle_id,
                f"IMPLAUSIBLE_SPEED_JUMP ({round(dist_km / dt_hours, 1)} km/h)",
                event.model_dump(mode="json"),
            )
            return IngestResult(
                status="QUARANTINED",
                event_id=event.event_id,
                vehicle_id=event.vehicle_id,
                latest_position_updated=False,
                reason=f"Implausible jump: {round(dist_km, 2)} km in {round(dt_hours * 3600, 1)}s",
            )

    # 4. Deterministic Latest-Position Ordering: (event_timestamp, event_id)
    current_latest = repo.get_latest_position(event.tenant_id, event.vehicle_id)
    should_update = True
    if current_latest:
        cur_ts = current_latest["event_timestamp"].astimezone(timezone.utc) if isinstance(current_latest["event_timestamp"], datetime) else datetime.fromisoformat(str(current_latest["event_timestamp"]))
        if (ev_ts, event.event_id) <= (cur_ts, current_latest["last_event_id"]):
            should_update = False

    eta_info = compute_eta(event)
    latest = repo.insert_accepted_and_maybe_project(event, received_at, p_hash, should_update, eta_info)

    return IngestResult(
        status="ACCEPTED" if should_update else "ACCEPTED_LATE_HISTORY_ONLY",
        event_id=event.event_id,
        vehicle_id=event.vehicle_id,
        latest_position_updated=should_update,
        reason=None if should_update else "Late/out-of-order event preserved in history without overwriting newer projection",
        latest_position=latest,
    )
