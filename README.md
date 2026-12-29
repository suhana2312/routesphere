# RouteSphere — Fleet, Shipment, Dispatch & Real-Time Delivery Tracking Platform

RouteSphere is an enterprise logistics SaaS platform built for **Project 10** (15 Mandatory Assessments + AI & Agentic Engineering Extensions + GPS Capstone Challenge).

## Live Public URLs
- **Web Application (Frontend):** https://routesphere-web-six.vercel.app
- **Express Business API:** https://routesphere-api-five.vercel.app/api/v1
- **Tracking Service (FastAPI):** https://routesphere-tracking.vercel.app
- **Route Optimization Service (FastAPI):** https://routesphere-route.vercel.app
- **AI & Agentic Service (FastAPI):** https://routesphere-ai-three.vercel.app

## Architecture
- **Frontend (`apps/web`)**: Next.js 15 App Router, React, TypeScript, Tailwind CSS, Recharts, interactive SVG fleet map.
- **Business API (`services/api`)**: Node.js, Express, TypeScript, PostgreSQL (`pg`), Redis/BullMQ, JWT + Refresh Token Rotation, RBAC, SSE real-time stream.
- **Tracking Service (`services/tracking-service`)**: Python 3.12, FastAPI, Pydantic, idempotent GPS ingestion, quarantine, monotonic `(event_timestamp, event_id)` latest-position projection, ETA.
- **Route Optimization (`services/route-service`)**: Python 3.12, FastAPI, Nearest-Neighbor + 2-opt heuristic with weight/volume capacity, pickup-before-delivery precedence, and time windows.
- **AI & Agentic Service (`services/ai-service`)**: Python 3.12, FastAPI, provider-agnostic LLM boundary (`mock` | `openai_compatible`), tenant/role-isolated retrieval, prompt-injection & secret-redaction guardrails, MCP tool schemas, and bounded Delayed Shipment Resolution Agent with human approval.
- **Background Worker (`services/worker`)**: BullMQ worker for delay scans, notification retries, and `failed_jobs` persistence.

## Synthetic Demo Accounts (Password: `DemoPass123!`)
| Role | Email |
|---|---|
| Dispatcher | `dispatcher@apexfreight.demo` |
| Driver | `driver1@apexfreight.demo` |
| Warehouse Operator | `warehouse@apexfreight.demo` |
| Customer | `customer@apexfreight.demo` |
| Fleet Admin | `admin@apexfreight.demo` |

## Quick Start (Docker Compose)
```bash
cp .env.example .env
docker compose up --build
```
Run migrations and seed inside the API container (or locally):
```bash
cd services/api && npm run migrate && npm run seed
```

## Running Tests & AI Evaluations
```bash
# Python services + Capstone GPS tests
pytest services/route-service/tests services/tracking-service/tests services/ai-service/tests -v

# Deterministic AI Golden Dataset Evaluation
python evaluations/run_eval.py

# Express API tests
cd services/api && npm test
```

## Deployment (Free Tier: Vercel + Render)
- **Frontend (`apps/web`)**: Deploy to **Vercel** (Hobby free tier) with `NEXT_PUBLIC_API_URL` pointing to your Render Express API URL.
- **Backend Services + PostgreSQL (`render.yaml`)**: Deploy via Render Blueprint (`render.yaml`) on Render free tier (`AI_PROVIDER=mock` by default, zero paid API keys required).

## Maintainer
- **Suhana Krishna** ([@suhana2312](https://github.com/suhana2312))
