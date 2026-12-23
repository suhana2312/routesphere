from __future__ import annotations

import math
from datetime import datetime, timedelta
from typing import List, Literal, Optional
from pydantic import BaseModel, Field, model_validator

ROAD_CIRCUITY_FACTOR = 1.28  # Simulated road distance multiplier over straight-line Haversine
AVG_SPEED_KMH = 48.0


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def road_distance_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    return round(haversine_km(lat1, lng1, lat2, lng2) * ROAD_CIRCUITY_FACTOR, 3)


def travel_minutes(dist_km: float, speed_kmh: float = AVG_SPEED_KMH) -> float:
    return round((dist_km / max(speed_kmh, 5.0)) * 60.0, 2)


class StopInput(BaseModel):
    stop_id: str
    shipment_id: str
    stop_type: Literal["PICKUP", "DELIVERY"]
    address: str
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    weight_kg: float = Field(..., gt=0)
    volume_m3: float = Field(..., gt=0)
    window_start: datetime
    window_end: datetime
    service_duration_min: int = Field(default=10, ge=0, le=240)
    priority: Literal["LOW", "STANDARD", "HIGH", "URGENT"] = "STANDARD"

    @model_validator(mode="after")
    def validate_window(self) -> "StopInput":
        if self.window_end <= self.window_start:
            raise ValueError(f"Stop {self.stop_id}: window_end must be after window_start")
        return self


class DepotInput(BaseModel):
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    departure_time: datetime


class OptimizeRouteRequest(BaseModel):
    depot: DepotInput
    vehicle_max_weight_kg: float = Field(..., gt=0)
    vehicle_max_volume_m3: float = Field(..., gt=0)
    stops: List[StopInput]
    return_to_depot: bool = True


class ScheduledStop(BaseModel):
    sequence_order: int
    stop_id: str
    shipment_id: str
    stop_type: str
    address: str
    latitude: float
    longitude: float
    leg_distance_km: float
    leg_duration_min: float
    estimated_arrival_at: datetime
    estimated_departure_at: datetime


class InfeasibleStop(BaseModel):
    stop_id: str
    shipment_id: str
    reason_code: str
    detail: str


class OptimizeRouteResponse(BaseModel):
    algorithm: str
    estimate_disclaimer: str
    feasible: bool
    ordered_stops: List[ScheduledStop]
    infeasible_stops: List[InfeasibleStop]
    total_distance_km: float
    estimated_duration_min: float
    baseline_distance_km: float
    baseline_duration_min: float
    distance_saved_km: float
    limitations: List[str]


def _evaluate_sequence(
    depot: DepotInput,
    stops: List[StopInput],
    return_to_depot: bool,
) -> tuple[List[ScheduledStop], float, float]:
    scheduled: List[ScheduledStop] = []
    cur_lat, cur_lng = depot.latitude, depot.longitude
    cur_time = depot.departure_time
    total_dist = 0.0
    total_dur = 0.0

    for idx, stop in enumerate(stops, start=1):
        dist = road_distance_km(cur_lat, cur_lng, stop.latitude, stop.longitude)
        dur = travel_minutes(dist)
        arrival = cur_time + timedelta(minutes=dur)
        if arrival < stop.window_start:
            wait_min = (stop.window_start - arrival).total_seconds() / 60.0
            arrival = stop.window_start
            total_dur += wait_min
        departure = arrival + timedelta(minutes=stop.service_duration_min)
        total_dist += dist
        total_dur += dur + stop.service_duration_min
        scheduled.append(
            ScheduledStop(
                sequence_order=idx,
                stop_id=stop.stop_id,
                shipment_id=stop.shipment_id,
                stop_type=stop.stop_type,
                address=stop.address,
                latitude=stop.latitude,
                longitude=stop.longitude,
                leg_distance_km=dist,
                leg_duration_min=dur,
                estimated_arrival_at=arrival,
                estimated_departure_at=departure,
            )
        )
        cur_lat, cur_lng = stop.latitude, stop.longitude
        cur_time = departure

    if return_to_depot and stops:
        back_dist = road_distance_km(cur_lat, cur_lng, depot.latitude, depot.longitude)
        total_dist += back_dist
        total_dur += travel_minutes(back_dist)

    return scheduled, round(total_dist, 3), round(total_dur, 2)


def _respects_precedence_and_windows(depot: DepotInput, stops: List[StopInput]) -> bool:
    seen_pickups = set()
    cur_lat, cur_lng = depot.latitude, depot.longitude
    cur_time = depot.departure_time

    for s in stops:
        if s.stop_type == "PICKUP":
            seen_pickups.add(s.shipment_id)
        elif s.stop_type == "DELIVERY":
            # If there is a matching pickup in this route, it must have occurred first
            if any(x.shipment_id == s.shipment_id and x.stop_type == "PICKUP" for x in stops):
                if s.shipment_id not in seen_pickups:
                    return False

        dist = road_distance_km(cur_lat, cur_lng, s.latitude, s.longitude)
        arrival = cur_time + timedelta(minutes=travel_minutes(dist))
        if arrival > s.window_end:
            return False
        if arrival < s.window_start:
            arrival = s.window_start
        cur_time = arrival + timedelta(minutes=s.service_duration_min)
        cur_lat, cur_lng = s.latitude, s.longitude
    return True


def optimize_route(req: OptimizeRouteRequest) -> OptimizeRouteResponse:
    if not req.stops:
        return OptimizeRouteResponse(
            algorithm="nearest_neighbor_2opt_heuristic",
            estimate_disclaimer="Simulated road estimate (Haversine * 1.28 circuity factor at 48 km/h avg); not live traffic.",
            feasible=True,
            ordered_stops=[],
            infeasible_stops=[],
            total_distance_km=0.0,
            estimated_duration_min=0.0,
            baseline_distance_km=0.0,
            baseline_duration_min=0.0,
            distance_saved_km=0.0,
            limitations=["Empty stop list provided; nothing to optimize."],
        )

    infeasible: List[InfeasibleStop] = []
    candidate_stops: List[StopInput] = []

    # 1. Capacity check per shipment (sum of unique shipment loads)
    shipment_loads = {}
    for s in req.stops:
        if s.shipment_id not in shipment_loads:
            shipment_loads[s.shipment_id] = (s.weight_kg, s.volume_m3)

    used_weight = 0.0
    used_volume = 0.0
    accepted_shipments = set()
    for ship_id, (w, v) in shipment_loads.items():
        if used_weight + w <= req.vehicle_max_weight_kg and used_volume + v <= req.vehicle_max_volume_m3:
            used_weight += w
            used_volume += v
            accepted_shipments.add(ship_id)

    for s in req.stops:
        if s.shipment_id not in accepted_shipments:
            infeasible.append(
                InfeasibleStop(
                    stop_id=s.stop_id,
                    shipment_id=s.shipment_id,
                    reason_code="CAPACITY_EXCEEDED",
                    detail=f"Adding shipment {s.shipment_id} exceeds vehicle capacity ({req.vehicle_max_weight_kg}kg / {req.vehicle_max_volume_m3}m3).",
                )
            )
        else:
            candidate_stops.append(s)

    # Baseline order (input order)
    _, base_dist, base_dur = _evaluate_sequence(req.depot, candidate_stops, req.return_to_depot)

    # 2. Nearest-neighbor construction respecting pickup-before-delivery & time windows
    remaining = list(candidate_stops)
    ordered: List[StopInput] = []
    picked_up = set()
    cur_lat, cur_lng = req.depot.latitude, req.depot.longitude
    cur_time = req.depot.departure_time

    while remaining:
        eligible = [
            s
            for s in remaining
            if s.stop_type == "PICKUP"
            or not any(x.shipment_id == s.shipment_id and x.stop_type == "PICKUP" for x in candidate_stops)
            or s.shipment_id in picked_up
        ]
        if not eligible:
            for rem in remaining:
                infeasible.append(
                    InfeasibleStop(
                        stop_id=rem.stop_id,
                        shipment_id=rem.shipment_id,
                        reason_code="PRECEDENCE_BLOCKED",
                        detail="Delivery stop could not be scheduled because its pickup was infeasible.",
                    )
                )
            break

        # Filter by reachable time window
        best_stop: Optional[StopInput] = None
        best_score = float("inf")
        for s in eligible:
            dist = road_distance_km(cur_lat, cur_lng, s.latitude, s.longitude)
            arr = cur_time + timedelta(minutes=travel_minutes(dist))
            if arr <= s.window_end:
                priority_bonus = {"URGENT": 0.65, "HIGH": 0.85, "STANDARD": 1.0, "LOW": 1.1}[s.priority]
                score = dist * priority_bonus
                if score < best_score:
                    best_score = score
                    best_stop = s

        if best_stop is None:
            # No remaining eligible stop can meet its time window
            for rem in remaining:
                infeasible.append(
                    InfeasibleStop(
                        stop_id=rem.stop_id,
                        shipment_id=rem.shipment_id,
                        reason_code="TIME_WINDOW_MISSED",
                        detail=f"Cannot arrive before window_end ({rem.window_end.isoformat()}).",
                    )
                )
            break

        ordered.append(best_stop)
        remaining.remove(best_stop)
        if best_stop.stop_type == "PICKUP":
            picked_up.add(best_stop.shipment_id)
        dist = road_distance_km(cur_lat, cur_lng, best_stop.latitude, best_stop.longitude)
        arr = max(best_stop.window_start, cur_time + timedelta(minutes=travel_minutes(dist)))
        cur_time = arr + timedelta(minutes=best_stop.service_duration_min)
        cur_lat, cur_lng = best_stop.latitude, best_stop.longitude

    # 3. 2-opt local search improvement (preserving precedence and time windows)
    if len(ordered) >= 4:
        improved = True
        _, best_dist, _ = _evaluate_sequence(req.depot, ordered, req.return_to_depot)
        while improved:
            improved = False
            for i in range(len(ordered) - 1):
                for j in range(i + 2, len(ordered)):
                    candidate = ordered[:i] + list(reversed(ordered[i:j])) + ordered[j:]
                    if _respects_precedence_and_windows(req.depot, candidate):
                        _, cand_dist, _ = _evaluate_sequence(req.depot, candidate, req.return_to_depot)
                        if cand_dist + 1e-6 < best_dist:
                            ordered = candidate
                            best_dist = cand_dist
                            improved = True
                            break
                if improved:
                    break

    scheduled, opt_dist, opt_dur = _evaluate_sequence(req.depot, ordered, req.return_to_depot)

    return OptimizeRouteResponse(
        algorithm="nearest_neighbor_2opt_heuristic",
        estimate_disclaimer="Simulated road estimate (Haversine * 1.28 circuity factor at 48 km/h avg); not live traffic.",
        feasible=len(infeasible) == 0,
        ordered_stops=scheduled,
        infeasible_stops=infeasible,
        total_distance_km=opt_dist,
        estimated_duration_min=opt_dur,
        baseline_distance_km=base_dist,
        baseline_duration_min=base_dur,
        distance_saved_km=round(max(0.0, base_dist - opt_dist), 3),
        limitations=[
            "Heuristic solver (Nearest Neighbor + 2-opt); does not guarantee global mathematical optimality.",
            "Travel times use a static 48 km/h average and 1.28x circuity factor rather than live road traffic.",
        ],
    )
