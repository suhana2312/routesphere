-- =============================================================================
-- RouteSphere Migration 002: Shipments, Routes, Dispatch, GPS & Audit
-- =============================================================================

-- 1. Shipments
CREATE TABLE IF NOT EXISTS shipments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    tracking_number VARCHAR(40) NOT NULL UNIQUE,
    customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
    warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    status VARCHAR(30) NOT NULL DEFAULT 'CREATED' CHECK (status IN (
        'CREATED',
        'READY_FOR_DISPATCH',
        'ASSIGNED',
        'PICKED_UP',
        'IN_TRANSIT',
        'OUT_FOR_DELIVERY',
        'DELIVERED',
        'CANCELLED',
        'FAILED_DELIVERY',
        'RETURNED'
    )),
    priority VARCHAR(20) NOT NULL DEFAULT 'STANDARD' CHECK (priority IN ('LOW', 'STANDARD', 'HIGH', 'URGENT')),
    pickup_address TEXT NOT NULL,
    pickup_lat DOUBLE PRECISION NOT NULL CHECK (pickup_lat BETWEEN -90 AND 90),
    pickup_lng DOUBLE PRECISION NOT NULL CHECK (pickup_lng BETWEEN -180 AND 180),
    delivery_address TEXT NOT NULL,
    delivery_lat DOUBLE PRECISION NOT NULL CHECK (delivery_lat BETWEEN -90 AND 90),
    delivery_lng DOUBLE PRECISION NOT NULL CHECK (delivery_lng BETWEEN -180 AND 180),
    total_weight_kg DOUBLE PRECISION NOT NULL CHECK (total_weight_kg > 0),
    total_volume_m3 DOUBLE PRECISION NOT NULL CHECK (total_volume_m3 > 0),
    window_start TIMESTAMPTZ NOT NULL,
    window_end TIMESTAMPTZ NOT NULL,
    estimated_arrival_at TIMESTAMPTZ NULL,
    delivered_at TIMESTAMPTZ NULL,
    is_delayed BOOLEAN NOT NULL DEFAULT FALSE,
    delay_reason TEXT NULL,
    shipping_label_code VARCHAR(80) NULL,
    notes TEXT NULL,
    created_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (window_end > window_start)
);

CREATE INDEX IF NOT EXISTS idx_shipments_tenant_status ON shipments(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_shipments_customer ON shipments(tenant_id, customer_id);
CREATE INDEX IF NOT EXISTS idx_shipments_warehouse ON shipments(tenant_id, warehouse_id);

-- 2. Shipment Packages
CREATE TABLE IF NOT EXISTS shipment_packages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    shipment_id UUID NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
    sku VARCHAR(80) NOT NULL,
    description VARCHAR(255) NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
    weight_kg DOUBLE PRECISION NOT NULL CHECK (weight_kg > 0),
    volume_m3 DOUBLE PRECISION NOT NULL CHECK (volume_m3 > 0),
    fragile BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_packages_shipment ON shipment_packages(shipment_id);

-- 3. Route Plans & Versions
CREATE TABLE IF NOT EXISTS route_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name VARCHAR(150) NOT NULL,
    vehicle_id UUID NULL REFERENCES vehicles(id) ON DELETE SET NULL,
    driver_id UUID NULL REFERENCES drivers(id) ON DELETE SET NULL,
    warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    status VARCHAR(30) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'CONFIRMED', 'ACTIVE', 'COMPLETED', 'CANCELLED')),
    optimization_algorithm VARCHAR(80) NOT NULL DEFAULT 'nearest_neighbor_2opt',
    total_distance_km DOUBLE PRECISION NOT NULL DEFAULT 0,
    estimated_duration_min DOUBLE PRECISION NOT NULL DEFAULT 0,
    baseline_distance_km DOUBLE PRECISION NOT NULL DEFAULT 0,
    baseline_duration_min DOUBLE PRECISION NOT NULL DEFAULT 0,
    infeasible_stops JSONB NOT NULL DEFAULT '[]'::jsonb,
    polyline_coords JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS route_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    route_plan_id UUID NOT NULL REFERENCES route_plans(id) ON DELETE CASCADE,
    version_number INTEGER NOT NULL,
    stops_snapshot JSONB NOT NULL,
    total_distance_km DOUBLE PRECISION NOT NULL,
    estimated_duration_min DOUBLE PRECISION NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (route_plan_id, version_number)
);

-- 4. Shipment Stops
CREATE TABLE IF NOT EXISTS shipment_stops (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    route_plan_id UUID NULL REFERENCES route_plans(id) ON DELETE SET NULL,
    shipment_id UUID NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
    stop_type VARCHAR(20) NOT NULL CHECK (stop_type IN ('PICKUP', 'DELIVERY')),
    sequence_order INTEGER NOT NULL DEFAULT 1,
    address TEXT NOT NULL,
    latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    window_start TIMESTAMPTZ NOT NULL,
    window_end TIMESTAMPTZ NOT NULL,
    service_duration_min INTEGER NOT NULL DEFAULT 10,
    planned_arrival_at TIMESTAMPTZ NULL,
    actual_arrival_at TIMESTAMPTZ NULL,
    status VARCHAR(25) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ARRIVED', 'COMPLETED', 'SKIPPED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stops_route_seq ON shipment_stops(route_plan_id, sequence_order);
CREATE INDEX IF NOT EXISTS idx_stops_shipment ON shipment_stops(shipment_id);

-- 5. Dispatch Assignments (Concurrency-safe active assignment constraints)
CREATE TABLE IF NOT EXISTS dispatch_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    shipment_id UUID NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
    vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
    driver_id UUID NOT NULL REFERENCES drivers(id) ON DELETE RESTRICT,
    route_plan_id UUID NULL REFERENCES route_plans(id) ON DELETE SET NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ACKNOWLEDGED', 'COMPLETED', 'REASSIGNED', 'CANCELLED')),
    assigned_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
    acknowledged_at TIMESTAMPTZ NULL,
    completed_at TIMESTAMPTZ NULL,
    notes TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Only ONE active/acknowledged assignment per shipment at a time
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_assignment_shipment
    ON dispatch_assignments(shipment_id)
    WHERE status IN ('ACTIVE', 'ACKNOWLEDGED');

CREATE INDEX IF NOT EXISTS idx_assignments_driver_status ON dispatch_assignments(tenant_id, driver_id, status);
CREATE INDEX IF NOT EXISTS idx_assignments_vehicle_status ON dispatch_assignments(tenant_id, vehicle_id, status);

-- 6. GPS Event History (Immutable, idempotent by tenant_id + event_id)
CREATE TABLE IF NOT EXISTS gps_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    event_id VARCHAR(128) NOT NULL,
    vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    assignment_id UUID NULL REFERENCES dispatch_assignments(id) ON DELETE SET NULL,
    shipment_id UUID NULL REFERENCES shipments(id) ON DELETE SET NULL,
    latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    speed_kmh DOUBLE PRECISION NULL CHECK (speed_kmh IS NULL OR speed_kmh >= 0),
    heading_deg DOUBLE PRECISION NULL CHECK (heading_deg IS NULL OR (heading_deg >= 0 AND heading_deg <= 360)),
    accuracy_m DOUBLE PRECISION NULL CHECK (accuracy_m IS NULL OR accuracy_m >= 0),
    sequence_num BIGINT NULL,
    event_timestamp TIMESTAMPTZ NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
    payload_hash VARCHAR(64) NOT NULL,
    UNIQUE (tenant_id, event_id)
);

CREATE INDEX IF NOT EXISTS idx_gps_events_vehicle_time
    ON gps_events(tenant_id, vehicle_id, event_timestamp DESC, event_id DESC);

-- 7. Quarantined / Conflicting / Invalid GPS Events
CREATE TABLE IF NOT EXISTS gps_quarantined_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NULL,
    event_id VARCHAR(128) NULL,
    vehicle_id UUID NULL,
    reason VARCHAR(120) NOT NULL,
    raw_payload JSONB NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_gps_quarantine_tenant ON gps_quarantined_events(tenant_id, received_at DESC);

-- 8. Latest Vehicle Position Projection (Derived transactionally from gps_events)
CREATE TABLE IF NOT EXISTS latest_vehicle_positions (
    vehicle_id UUID PRIMARY KEY REFERENCES vehicles(id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    last_event_id VARCHAR(128) NOT NULL,
    shipment_id UUID NULL REFERENCES shipments(id) ON DELETE SET NULL,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    speed_kmh DOUBLE PRECISION NULL,
    heading_deg DOUBLE PRECISION NULL,
    event_timestamp TIMESTAMPTZ NOT NULL,
    received_at TIMESTAMPTZ NOT NULL,
    remaining_distance_km DOUBLE PRECISION NULL,
    eta_minutes DOUBLE PRECISION NULL,
    eta_calculated_at TIMESTAMPTZ NULL,
    is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_latest_pos_tenant ON latest_vehicle_positions(tenant_id);

-- 9. Shipment Status History
CREATE TABLE IF NOT EXISTS shipment_status_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    shipment_id UUID NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
    from_status VARCHAR(30) NULL,
    to_status VARCHAR(30) NOT NULL,
    changed_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
    reason TEXT NULL,
    correlation_id VARCHAR(100) NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_status_history_shipment ON shipment_status_history(shipment_id, created_at DESC);

-- 10. Delay Alerts (Tracked separately from shipment lifecycle state)
CREATE TABLE IF NOT EXISTS delay_alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    shipment_id UUID NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
    severity VARCHAR(20) NOT NULL DEFAULT 'MEDIUM' CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
    delay_minutes INTEGER NOT NULL CHECK (delay_minutes >= 0),
    reason TEXT NOT NULL,
    status VARCHAR(25) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ACKNOWLEDGED', 'RESOLVED')),
    detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_delay_alerts_tenant_status ON delay_alerts(tenant_id, status);

-- 11. Proof of Delivery (POD)
CREATE TABLE IF NOT EXISTS proof_of_delivery (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    shipment_id UUID NOT NULL UNIQUE REFERENCES shipments(id) ON DELETE CASCADE,
    driver_id UUID NULL REFERENCES drivers(id) ON DELETE SET NULL,
    recipient_name VARCHAR(150) NOT NULL,
    signature_data TEXT NULL,
    photo_url TEXT NULL,
    notes TEXT NULL,
    delivered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. Notifications
CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID NULL REFERENCES users(id) ON DELETE CASCADE,
    shipment_id UUID NULL REFERENCES shipments(id) ON DELETE CASCADE,
    event_type VARCHAR(60) NOT NULL,
    channel VARCHAR(20) NOT NULL DEFAULT 'IN_APP' CHECK (channel IN ('IN_APP', 'EMAIL_SANDBOX', 'SMS_SANDBOX')),
    title VARCHAR(200) NOT NULL,
    message TEXT NOT NULL,
    dedup_key VARCHAR(160) NULL,
    delivery_status VARCHAR(25) NOT NULL DEFAULT 'SENT' CHECK (delivery_status IN ('PENDING', 'SENT', 'FAILED')),
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, dedup_key)
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(tenant_id, user_id, is_read, created_at DESC);

-- 13. Failed Jobs & Idempotency Records
CREATE TABLE IF NOT EXISTS failed_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NULL REFERENCES tenants(id) ON DELETE SET NULL,
    queue_name VARCHAR(80) NOT NULL,
    job_name VARCHAR(80) NOT NULL,
    job_id VARCHAR(128) NOT NULL,
    payload JSONB NOT NULL,
    error_message TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 1,
    status VARCHAR(25) NOT NULL DEFAULT 'FAILED' CHECK (status IN ('FAILED', 'RETRIED', 'RESOLVED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMPTZ NULL
);

CREATE TABLE IF NOT EXISTS idempotency_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    idempotency_key VARCHAR(160) NOT NULL,
    endpoint VARCHAR(160) NOT NULL,
    request_hash VARCHAR(64) NOT NULL,
    response_status INTEGER NOT NULL,
    response_body JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, idempotency_key, endpoint)
);

-- 14. Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NULL REFERENCES tenants(id) ON DELETE SET NULL,
    actor_user_id UUID NULL REFERENCES users(id) ON DELETE SET NULL,
    actor_role VARCHAR(40) NULL,
    action VARCHAR(100) NOT NULL,
    resource_type VARCHAR(80) NOT NULL,
    resource_id VARCHAR(120) NULL,
    correlation_id VARCHAR(100) NULL,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_tenant_time ON audit_logs(tenant_id, created_at DESC);
