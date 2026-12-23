# RouteSphere — Live Technical Review & Viva Preparation Guide

## 1. Browser-to-Database Request Flow (Dispatch Assignment)
1. Dispatcher selects a shipment, available vehicle, and driver in `apps/web/src/app/dispatch/page.tsx` and submits `POST /api/v1/dispatch/assign`.
2. Express `authenticate` middleware verifies the JWT access token and attaches `req.user` (`tenantId`, `role`). `requireRoles('DISPATCHER', 'FLEET_ADMIN')` enforces RBAC.
3. `assignShipmentTransactional` opens a PostgreSQL transaction (`BEGIN`), locks the shipment, vehicle, and driver rows with `SELECT ... FOR UPDATE`, verifies no blocking `maintenance_records`, checks `total_weight_kg <= max_weight_kg` and `total_volume_m3 <= max_volume_m3`, inserts `dispatch_assignments`, updates `vehicles`, `drivers`, `shipments`, `shipment_status_history`, `notifications` (idempotent `dedup_key`), and `audit_logs`, then commits (`COMMIT`).
4. `sseHub.publish()` broadcasts `shipment.assigned` to connected tenant clients.

## 2. Capstone GPS Ordering & Idempotency
- **Why separate `event_timestamp` and `received_at`?** Devices buffer events offline; `received_at` records server ingestion time while `event_timestamp` records true chronological occurrence.
- **How are duplicates and conflicts handled?** `UNIQUE(tenant_id, event_id)` + `payload_hash`. Identical payloads return `DUPLICATE_IGNORED` without side effects; conflicting payloads with the same `event_id` are quarantined in `gps_quarantined_events`.
- **How are out-of-order events handled?** Accepted late events are inserted into `gps_events` (preserving complete history), but `latest_vehicle_positions` only updates when `(event_timestamp, event_id) > (current.event_timestamp, current.last_event_id)`.

## 3. Known Limitations & Mocked Integrations
- **Geocoding & Maps:** Uses deterministic mock geocoding by default (`GEOCODING_MODE=mock`) with optional OpenStreetMap Nominatim lookup; SVG map renders live coordinates from PostgreSQL without external paid map API keys.
- **Route Optimization:** Uses Nearest-Neighbor + 2-opt heuristic with a `1.28x` road circuity factor and `48 km/h` average speed (not live road traffic).
- **Notifications:** Email/SMS channels use sandbox adapters; in-app notifications persist to PostgreSQL `notifications`.
- **LLM Provider:** Defaults to `MockDeterministicProvider` (`AI_PROVIDER=mock`) for deterministic CI and zero-cost demos; supports `openai_compatible` when configured.
