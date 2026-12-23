-- =============================================================================
-- RouteSphere Migration 003: AI Knowledge Retrieval, Agent Checkpoints & Audit
-- =============================================================================

-- Attempt to enable pgvector if installed on the PostgreSQL server
DO $$
BEGIN
    CREATE EXTENSION IF NOT EXISTS vector;
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'pgvector extension not available; using JSONB embedding fallback';
END $$;

-- 1. Knowledge Documents (Tenant- and Role-scoped)
CREATE TABLE IF NOT EXISTS knowledge_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    source_type VARCHAR(60) NOT NULL, -- 'SHIPMENT_SOP', 'POLICY', 'FLEET_MANUAL', 'INCIDENT_PLAYBOOK'
    source_ref VARCHAR(255) NOT NULL,
    title VARCHAR(255) NOT NULL,
    content TEXT NOT NULL,
    content_hash VARCHAR(64) NOT NULL,
    allowed_roles TEXT[] NOT NULL DEFAULT ARRAY['DISPATCHER', 'FLEET_ADMIN'],
    access_scope VARCHAR(40) NOT NULL DEFAULT 'TENANT' CHECK (access_scope IN ('TENANT', 'WAREHOUSE', 'PUBLIC_DOC')),
    warehouse_id UUID NULL REFERENCES warehouses(id) ON DELETE SET NULL,
    retention_until TIMESTAMPTZ NULL,
    revoked_at TIMESTAMPTZ NULL,
    version INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, source_ref)
);

CREATE INDEX IF NOT EXISTS idx_kdocs_tenant_active ON knowledge_documents(tenant_id, revoked_at);

-- 2. Knowledge Chunks & Embeddings
CREATE TABLE IF NOT EXISTS knowledge_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    document_id UUID NOT NULL REFERENCES knowledge_documents(id) ON DELETE CASCADE,
    chunk_index INTEGER NOT NULL,
    chunk_text TEXT NOT NULL,
    content_hash VARCHAR(64) NOT NULL,
    allowed_roles TEXT[] NOT NULL DEFAULT ARRAY['DISPATCHER', 'FLEET_ADMIN'],
    embedding_version VARCHAR(60) NOT NULL DEFAULT 'deterministic-v1',
    embedding_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    revoked_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (document_id, chunk_index)
);

CREATE INDEX IF NOT EXISTS idx_kchunks_tenant_active ON knowledge_chunks(tenant_id, revoked_at);

-- 3. AI Conversations & Messages
CREATE TABLE IF NOT EXISTS ai_conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_code VARCHAR(40) NOT NULL,
    title VARCHAR(200) NOT NULL DEFAULT 'Logistics Assistant',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
    sender VARCHAR(20) NOT NULL CHECK (sender IN ('USER', 'ASSISTANT', 'SYSTEM')),
    content TEXT NOT NULL,
    citations JSONB NOT NULL DEFAULT '[]'::jsonb,
    feedback_rating VARCHAR(20) NULL CHECK (feedback_rating IN ('UP', 'DOWN')),
    user_correction TEXT NULL,
    correlation_id VARCHAR(100) NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. AI Request Metadata & Usage Records (No secrets or raw PII logged)
CREATE TABLE IF NOT EXISTS ai_request_metadata (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID NULL REFERENCES users(id) ON DELETE SET NULL,
    correlation_id VARCHAR(100) NOT NULL,
    provider VARCHAR(60) NOT NULL,
    model VARCHAR(100) NOT NULL,
    prompt_version VARCHAR(40) NOT NULL,
    status VARCHAR(30) NOT NULL CHECK (status IN ('SUCCESS', 'FALLBACK', 'RATE_LIMITED', 'ERROR', 'DISABLED')),
    latency_ms INTEGER NOT NULL DEFAULT 0,
    prompt_tokens INTEGER NOT NULL DEFAULT 0,
    completion_tokens INTEGER NOT NULL DEFAULT 0,
    estimated_cost_usd NUMERIC(10, 6) NOT NULL DEFAULT 0,
    error_code VARCHAR(80) NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_req_tenant_time ON ai_request_metadata(tenant_id, created_at DESC);

-- 5. Agent Executions, Tool Calls & Human Approvals
CREATE TABLE IF NOT EXISTS agent_executions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    initiated_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    workflow_name VARCHAR(80) NOT NULL DEFAULT 'delayed_shipment_resolution',
    shipment_id UUID NULL REFERENCES shipments(id) ON DELETE SET NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'RUNNING'
        CHECK (status IN ('RUNNING', 'AWAITING_APPROVAL', 'APPROVED', 'REJECTED', 'COMPLETED', 'FAILED', 'CANCELLED', 'ESCALATED')),
    current_node VARCHAR(80) NOT NULL DEFAULT 'START',
    step_count INTEGER NOT NULL DEFAULT 0,
    tool_call_count INTEGER NOT NULL DEFAULT 0,
    state_checkpoint JSONB NOT NULL DEFAULT '{}'::jsonb,
    proposed_action JSONB NULL,
    final_summary TEXT NULL,
    correlation_id VARCHAR(100) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS agent_tool_calls (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    execution_id UUID NOT NULL REFERENCES agent_executions(id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    tool_name VARCHAR(100) NOT NULL,
    is_write_tool BOOLEAN NOT NULL DEFAULT FALSE,
    input_payload JSONB NOT NULL,
    output_payload JSONB NULL,
    status VARCHAR(30) NOT NULL CHECK (status IN ('SUCCESS', 'DENIED', 'ERROR', 'PENDING_APPROVAL')),
    latency_ms INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS approval_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    execution_id UUID NOT NULL REFERENCES agent_executions(id) ON DELETE CASCADE,
    proposed_action JSONB NOT NULL,
    decision VARCHAR(25) NOT NULL DEFAULT 'PENDING' CHECK (decision IN ('PENDING', 'APPROVED', 'REJECTED')),
    decided_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
    decision_notes TEXT NULL,
    idempotency_key VARCHAR(160) NOT NULL,
    executed_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, idempotency_key)
);
