# RouteSphere System Architecture

## 1. High-Level Architecture

```mermaid
flowchart LR
  User["Users (Dispatcher / Driver / Warehouse / Customer / Admin)"] --> Web["Next.js App Router (apps/web)"]
  Web -->|HTTPS REST + SSE| API["Express.js Business API (services/api)"]
  API -->|SQL + Transactions| PG[("PostgreSQL 16 + pgvector")]
  API -->|Queues & Pub/Sub| Redis[("Redis")]
  Worker["BullMQ Background Worker (services/worker)"] -->|Jobs & Retries| Redis
  Worker -->|Read/Write| PG
  API -->|Internal HMAC| Track["FastAPI Tracking Service (services/tracking-service)"]
  API -->|Internal HMAC| Route["Python Route Service (services/route-service)"]
  API -->|Internal HMAC| AI["FastAPI AI & Agent Service (services/ai-service)"]
  Track -->|SQL| PG
  Route -->|SQL| PG
  AI -->|pgvector + Checkpoints| PG
```

## 2. Service Ownership Boundaries

| Entity / Domain | Authoritative Owner | Consumers |
|---|---|---|
| Tenants, Users, Roles, Sessions | Express API (`services/api`) | All services (via JWT / internal claims) |
| Shipments, Packages, Stops, Status History, POD | Express API (`services/api`) | Tracking, Route, AI (read-only) |
| Vehicles, Drivers, Warehouses, Maintenance | Express API (`services/api`) | Dispatch, Route, AI |
| Assignments & Concurrency Locks | Express API (`services/api`) | Tracking, Worker |
| GPS Event History, Quarantined Events, Latest Position, ETA | FastAPI Tracking Service (`services/tracking-service`) | Express API (SSE), Frontend Map |
| Route Plans, Route Versions, Optimization Runs | Python Route Service (`services/route-service`) | Express API, Frontend Route Planner |
| Knowledge Docs, Chunks, Embeddings, AI Conversations, Agent Checkpoints, Approvals | FastAPI AI Service (`services/ai-service`) | Express API, Frontend AI Assistant |
| Notifications, Delay Scans, Failed Job Recovery | BullMQ Worker (`services/worker`) | Express API, PostgreSQL |

## 3. Shipment Lifecycle State Machine

```mermaid
stateDiagram-v2
  [*] --> CREATED
  CREATED --> READY_FOR_DISPATCH
  CREATED --> CANCELLED
  READY_FOR_DISPATCH --> ASSIGNED
  READY_FOR_DISPATCH --> CANCELLED
  ASSIGNED --> PICKED_UP
  ASSIGNED --> READY_FOR_DISPATCH : Unassigned / Reassigned
  ASSIGNED --> CANCELLED
  PICKED_UP --> IN_TRANSIT
  IN_TRANSIT --> OUT_FOR_DELIVERY
  IN_TRANSIT --> FAILED_DELIVERY
  OUT_FOR_DELIVERY --> DELIVERED
  OUT_FOR_DELIVERY --> FAILED_DELIVERY
  FAILED_DELIVERY --> OUT_FOR_DELIVERY : Retry Delivery
  FAILED_DELIVERY --> RETURNED
  DELIVERED --> [*]
  CANCELLED --> [*]
  RETURNED --> [*]
```

## 4. GPS Ingestion & Projection Flow (Capstone)

```mermaid
flowchart TD
  In["GPS Event (event_id, vehicle_id, lat, lng, event_timestamp)"] --> Auth{"Authorized Vehicle & Tenant?"}
  Auth -- No --> Reject403["403 Reject & Audit"]
  Auth -- Yes --> Valid{"Valid Coords, Finite, Plausible Speed?"}
  Valid -- No --> Quarantine["Insert gps_quarantined_events"]
  Valid -- Yes --> Idemp{"event_id Exists?"}
  Idemp -- Same Payload --> Dup["Return 200 Duplicate (No Side Effects)"]
  Idemp -- Conflicting Payload --> Quarantine
  Idemp -- New --> Insert["Insert gps_events (Immutable History)"]
  Insert --> Compare{"Newer than latest_vehicle_positions? (event_timestamp, event_id)"}
  Compare -- Yes --> UpdateProj["Update latest_vehicle_positions + ETA"]
  Compare -- No (Late Event) --> KeepProj["Preserve History Only (Do Not Overwrite Latest)"]
  UpdateProj --> Pub["Publish SSE Update via Redis"]
```

## 5. AI & Agentic Workflow Sequence

```mermaid
sequenceDiagram
  participant U as Dispatcher
  participant W as Next.js UI
  participant A as Express API
  participant AI as FastAPI AI Service
  participant DB as PostgreSQL

  U->>W: Ask / Trigger Delayed Shipment Agent
  W->>A: POST /api/v1/ai/agent/delayed-shipment
  A->>AI: Forward with Tenant + Role Claims + Correlation ID
  AI->>DB: Grounded Retrieval (pgvector filtered by tenant_id & allowed_roles)
  AI->>AI: Bounded LangGraph-style State Machine (Inspect -> Check Fleet -> Propose)
  AI->>DB: Persist Checkpoint (AWAITING_APPROVAL)
  AI-->>W: Structured Proposal + Evidence Citations
  U->>W: Click Approve Reassignment
  W->>A: POST /api/v1/ai/approvals/:id/approve
  A->>AI: Execute Approved Action (Idempotency Key)
  AI->>A: Re-verify Availability & Execute Reassignment
  AI->>DB: Record Approval & Audit Event
```
