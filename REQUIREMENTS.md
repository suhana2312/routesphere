# RouteSphere — Requirements & Assessment Compliance Matrix

**Project:** Project 10 — RouteSphere: Fleet, Shipment, Dispatch & Real-Time Delivery Tracking Platform  
**Authoritative Specification:** Learner Project Scope & Assessment Handbook (Version 1.0, Pages 1–17)  
**Total Marks:** 15 Assessments × 100 Marks = 1,500 Marks  

**Status Legend:**
- `PASS` — Implemented and verified with automated tests/evidence
- `PARTIAL` — Implementation in progress or missing verification evidence
- `FAIL` — Missing functionality or failed verification
- `BLOCKED` — Requires unavailable credentials or external authorization

---

## 1. Core Architecture & Cross-Cutting Requirements

| ID | Requirement | Implementation Target | Tests / Verification | Status |
|---|---|---|---|---|
| ARCH-01 | Next.js App Router frontend (React, TypeScript, Tailwind CSS, TanStack Query, Zod) | `apps/web/` | Vitest + RTL + Playwright | PARTIAL |
| ARCH-02 | Express.js TypeScript REST API (versioned `/api/v1`, request IDs, structured logs, health/readiness) | `services/api/` | Jest/Vitest + Supertest | PARTIAL |
| ARCH-03 | Python 3 + FastAPI + Pydantic services (Tracking, Route Optimization, AI/Agent) | `services/tracking-service/`, `services/route-service/`, `services/ai-service/` | pytest + HTTPX | PARTIAL |
| ARCH-04 | PostgreSQL authoritative system of record (migrations, constraints, transactions, indexes, pgvector) | `database/migrations/`, `database/seeds/` | Integration + migration tests | PARTIAL |
| ARCH-05 | Redis + BullMQ background worker (retries, idempotency, failed-job recovery) | `services/worker/` | Worker & retry tests | PARTIAL |
| ARCH-06 | Real-time updates (SSE/WebSocket with reconnection & missed-event recovery) | `services/api/src/realtime/`, `apps/web/` | Integration & E2E tests | PARTIAL |
| ARCH-07 | 5 User Roles (Dispatcher, Driver, Warehouse Operator, Customer, Fleet Admin) + Tenant Isolation | `services/api/src/middleware/auth.ts`, `docs/role-permission-matrix.md` | Security & RBAC tests | PARTIAL |

---

## 2. 15 Mandatory Assessments + AI & Agentic Engineering Extensions

### Assessment 01 — Logistics Frontend (+ AI-Assisted UX)
- **PDF Objective:** Dispatcher map/list views, driver task interface, warehouse dashboard, customer tracking page, fleet management screens, plus responsive AI assistant with streaming/progressive responses, source citations, feedback/correction, and graceful degradation.
- **Implementation:** `apps/web/src/app/` (dashboard, dispatch, shipments, fleet, drivers, driver-portal, warehouse, route-planner, tracking, track/[trackingNumber], maintenance, notifications, analytics, ai-assistant, login)
- **Status:** `PARTIAL`

### Assessment 02 — Logistics Backend APIs (+ LLM-Backed Application APIs)
- **PDF Objective:** REST APIs for auth, shipments, fleet, drivers, warehouses, assignments, routes, tracking events, delivery proof, maintenance, notifications, analytics, audit logs, plus provider-agnostic LLM boundary with versioned prompts, token/timeout limits, retries, correlation IDs, and redaction.
- **Implementation:** `services/api/src/routes/v1/`, `services/ai-service/app/providers/`
- **Status:** `PARTIAL`

### Assessment 03 — Logistics Database (+ AI-Ready Data Model, Embeddings & Retrieval)
- **PDF Objective:** Normalized PostgreSQL schema for tenants, users, roles, sessions, customers, warehouses, drivers, vehicles, shipments, packages, stops, route plans/versions, assignments, GPS event history (separate from latest-position projection), status history, POD, maintenance, notifications, failed jobs, idempotency, audit logs, plus pgvector/embedding retrieval with tenant/role/retention filtering.
- **Implementation:** `database/migrations/001_core_schema.sql`, `002_tracking_and_dispatch.sql`, `003_ai_and_pgvector.sql`, `database/seeds/seed.sql`
- **Status:** `PARTIAL`

### Assessment 04 — Location and Role Security (+ AI Security, Privacy & Responsible Access)
- **PDF Objective:** JWT + refresh token rotation & revocation, RBAC, resource-level ownership (driver assigned-only, customer own-only, warehouse scoped), GPS privacy, rate limiting, secure file uploads, plus AI threat model, prompt-injection tests, secret/PII redaction, tool allowlists, and human approval.
- **Implementation:** `services/api/src/middleware/`, `services/ai-service/app/security/`, `docs/security-threat-model.md`, `tests/security/`
- **Status:** `PARTIAL`

### Assessment 05 — Python Route Optimization (+ Python AI Data & Knowledge Pipeline)
- **PDF Objective:** Multi-stop route sequencing with distance/time matrix, weight/volume capacity, delivery windows, pickup-before-delivery constraints, nearest-neighbor + 2-opt heuristic, infeasible stop reporting, benchmark, plus reproducible Python knowledge ingestion/chunking/dedup/embedding pipeline.
- **Implementation:** `services/route-service/app/`, `services/ai-service/app/pipeline/`
- **Verification:** `services/route-service/tests/test_route_optimizer.py` (4/4 PASSED)
- **Status:** `PASS`

### Assessment 06 — FastAPI Tracking Service (+ FastAPI Model & Retrieval Service)
- **PDF Objective:** Separately deployable FastAPI tracking service for GPS ingestion, validation, historical storage, latest-position projection, ETA calculation, aggregated fleet reporting, plus separately deployable FastAPI AI model & retrieval service with Pydantic contracts, bounded concurrency, fallback, and metrics.
- **Implementation:** `services/tracking-service/app/`, `services/ai-service/app/`
- **Verification:** `services/tracking-service/tests/test_gps_capstone.py` (4/4 PASSED), `services/ai-service/tests/test_ai_and_agent.py` (3/3 PASSED)
- **Status:** `PASS`

### Assessment 07 — Dispatch and Event Engine (+ Stateful Agentic Workflow)
- **PDF Objective:** Complete shipment lifecycle state machine (`CREATED -> READY_FOR_DISPATCH -> ASSIGNED -> PICKED_UP -> IN_TRANSIT -> OUT_FOR_DELIVERY -> DELIVERED` + `CANCELLED`, `FAILED_DELIVERY`, `RETURNED`), concurrency-safe assignment transactions, delay detection, idempotent retries, plus bounded stateful Delayed Shipment Resolution Agent with persistent checkpoints and human approval.
- **Implementation:** `services/api/src/services/dispatch.service.ts`, `services/worker/src/`, `services/ai-service/app/agent/`
- **Status:** `PARTIAL`

### Assessment 08 — Logistics Integrations (+ Tool Calling, External Systems & MCP)
- **PDF Objective:** Maps/geocoding adapter (OpenStreetMap/Nominatim + deterministic fallback), notification adapter (in-app + sandbox email/SMS with retries & idempotency), synthetic shipping label/tracking generator, webhook signature verification & replay protection, plus MCP server/adapter with read/write tool schemas and approval gates.
- **Implementation:** `services/api/src/integrations/`, `services/ai-service/app/mcp/`
- **Status:** `PARTIAL`

### Assessment 09 — Docker Logistics Stack (+ Containerized AI Runtime)
- **PDF Objective:** Dockerfiles for all services, `docker-compose.yml` with non-root containers, persistent volumes, private network, health checks, graceful shutdown, `.env.example`, and AI feature flag degradation.
- **Implementation:** `docker-compose.yml`, `apps/web/Dockerfile`, `services/*/Dockerfile`, `.env.example`
- **Status:** `PARTIAL`

### Assessment 10 — Git Collaboration (+ Versioned Prompts, Agent Definitions & Eval Datasets)
- **PDF Objective:** Meaningful commit history, feature branch / PR workflow docs, release tags, `CHANGELOG.md`, versioned prompts/tools/agent graphs/eval datasets with owners and rollback instructions.
- **Implementation:** `.git/`, `CHANGELOG.md`, `docs/git-workflow.md`, `evaluations/versions.json`
- **Status:** `PARTIAL`

### Assessment 11 — Logistics CI/CD (+ Deterministic AI Quality Gates)
- **PDF Objective:** GitHub Actions pipelines for lockfile install, typecheck, lint, unit/API/Python/integration/E2E tests, security/dependency/secret scans, Docker builds, plus deterministic AI evaluation gates with pass thresholds.
- **Implementation:** `.github/workflows/ci.yml`, `.github/workflows/ai-eval.yml`
- **Status:** `PARTIAL`

### Assessment 12 — Tracking and Dispatch Testing (+ AI Evaluation, Safety & Regression Testing)
- **PDF Objective:** Comprehensive GPS, dispatch, route optimization, integration, and frontend tests, plus versioned golden dataset (`evaluations/golden_dataset.json`) measuring task completion, groundedness, structured output, tool selection, refusal, latency, cost, and human review rubric.
- **Implementation:** `tests/`, `services/*/tests/`, `evaluations/`
- **Status:** `PARTIAL`

### Assessment 13 — Logistics API Documentation (+ AI, Agent & Tool API Documentation)
- **PDF Objective:** OpenAPI 3.1 specification, Postman collection, endpoint & state transition docs, tool JSON schemas, prompt/agent versions, and sequence diagram.
- **Implementation:** `docs/openapi.yaml`, `docs/routesphere.postman_collection.json`, `docs/api-documentation.md`
- **Status:** `PARTIAL`

### Assessment 14 — Logistics Deployment (+ Production Deployment & AI Observability)
- **PDF Objective:** Deployed frontend (Vercel) + backend/Python services + persistent PostgreSQL + Redis (Render/managed free tier), HTTPS, monitoring, backup/restore verification, AI observability metrics, feature flags, and fallback.
- **Implementation:** `render.yaml`, `vercel.json`, `docs/deployment-notes.md`, `infrastructure/`
- **Status:** `PARTIAL`

### Assessment 15 — Logistics Incident Simulation (+ Agentic Incident Response)
- **PDF Objective:** Controlled synthetic incident simulations (incorrect GPS, delayed tracking, route failure, queue backlog, notification outage, plus AI provider outage, degraded retrieval, runaway tool calls, unsafe proposal) with RCA reports and regression tests.
- **Implementation:** `docs/incidents/`, `tests/integration/incidents/`
- **Status:** `PARTIAL`

---

## 3. Domain-Specific Capstone Challenge (GPS Ordering, Idempotency & Projection)

| ID | Capstone Requirement | Implementation | Verification | Status |
|---|---|---|---|---|
| CAP-01 | Separate `event_timestamp` and `received_at` + stable `event_id` uniqueness constraint | `gps_events` table + `tracking-service` | `test_gps_capstone.py` (4/4 PASSED) | PASS |
| CAP-02 | Mandatory Scenario: Event A (10:00) -> Event B (10:05) -> Late Event C (10:02) -> Duplicate Event B (D) | `tracking-service/app/services/ingestion.py` | `test_gps_capstone.py` (4/4 PASSED) | PASS |
| CAP-03 | Quarantine invalid/conflicting events (`gps_quarantined_events`) & deterministic tie-breaker | `tracking-service/app/services/ingestion.py` | `test_gps_capstone.py` (4/4 PASSED) | PASS |
| CAP-04 | Rebuild `latest_vehicle_positions` projection transactionally from accepted history | `POST /api/v1/tracking/vehicles/:id/rebuild-projection` | `test_gps_capstone.py` (4/4 PASSED) | PASS |
