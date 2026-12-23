# RouteSphere Incident Simulation & Root Cause Analysis (Assessment 15)

## INC-001: Incorrect GPS Position / Implausible Jump & Out-of-Order Event
- **Scenario:** Device submits out-of-order Event C (10:02) after Event B (10:05), followed by a physically implausible coordinate jump (Chicago -> NYC in 10s).
- **Detection:** `tracking-service` logs `ACCEPTED_LATE_HISTORY_ONLY` for Event C and `QUARANTINED` (`IMPLAUSIBLE_SPEED_JUMP`) for the jump event.
- **Root Cause:** Network buffering delayed Event C; faulty GPS sensor emitted teleportation coordinates.
- **Impact:** Zero corruption of `latest_vehicle_positions` (remains Point B at 10:05).
- **Prevention & Regression Test:** `(event_timestamp, event_id)` monotonic projection guard + speed threshold (`180 km/h`) verified in `services/tracking-service/tests/test_gps_capstone.py`.

## INC-002: Delayed Tracking / Stale Signal Warning
- **Scenario:** Tracking interruption halts GPS updates for > 15 minutes.
- **Detection:** `GET /api/v1/tracking/vehicles/{id}/latest` computes `data_freshness_seconds > 900` and sets `stale_warning: true`.
- **Containment:** UI displays stale tracking warning; simulator provides signal-interruption toggle.

## INC-003: Route Calculation Failure (Capacity / Time Window Infeasibility)
- **Scenario:** Dispatch attempts to route shipments exceeding vehicle `max_weight_kg` or past `window_end`.
- **Detection:** `route-service` flags stops in `infeasible_stops` with `CAPACITY_EXCEEDED` / `TIME_WINDOW_MISSED`.
- **Regression Test:** `services/route-service/tests/test_route_optimizer.py`.

## INC-004: Queue Backlog & Notification Provider Outage
- **Scenario:** Sandbox notification adapter throws `SANDBOX_NOTIFICATION_PROVIDER_UNAVAILABLE`.
- **Detection:** Bounded retries exhaust (`maxRetries=2`), job is persisted to `failed_jobs` table (`status='FAILED'`) without crashing the API.
- **Recovery:** Worker/operator retries from `failed_jobs` idempotently using `dedup_key`.

## INC-005: AI Provider Outage & Unsafe Tool Proposal
- **Scenario:** Hosted OpenAI-compatible endpoint times out, and a `DRIVER` attempts to invoke the Delayed Shipment Agent or inject a prompt.
- **Containment:** `OpenAICompatibleProvider` falls back to `MockDeterministicProvider` (`is_fallback: true`); `AI_ENABLED=false` disables AI cleanly while Express dispatch/tracking remain 100% available. Prompt injection is blocked (`PROMPT_INJECTION_BLOCKED`), and unauthorized agent invocation returns `403`.
- **Regression Test:** `services/ai-service/tests/test_ai_and_agent.py` & `evaluations/run_eval.py`.
