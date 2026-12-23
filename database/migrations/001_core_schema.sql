-- =============================================================================
-- RouteSphere Migration 001: Core Entities, Tenants, Auth, Fleet & Warehouses
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Tenants / Organizations
CREATE TABLE IF NOT EXISTS tenants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(150) NOT NULL,
    slug VARCHAR(80) NOT NULL UNIQUE,
    status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED')),
    settings JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Roles
CREATE TABLE IF NOT EXISTS roles (
    code VARCHAR(40) PRIMARY KEY CHECK (code IN (
        'DISPATCHER',
        'DRIVER',
        'WAREHOUSE_OPERATOR',
        'CUSTOMER',
        'FLEET_ADMIN'
    )),
    description TEXT NOT NULL
);

INSERT INTO roles (code, description) VALUES
    ('DISPATCHER', 'Plans routes, assigns shipments to vehicles/drivers, monitors tracking and approves agent proposals'),
    ('DRIVER', 'Views assigned shipments and stops, updates delivery status, submits POD and simulated GPS'),
    ('WAREHOUSE_OPERATOR', 'Manages incoming/outgoing warehouse parcels, loading, and handover events'),
    ('CUSTOMER', 'Tracks own shipments, ETAs, and authorized proof of delivery'),
    ('FLEET_ADMIN', 'Manages fleet vehicles, drivers, maintenance, users, audit logs, and system settings')
ON CONFLICT (code) DO NOTHING;

-- 3. Users & Memberships
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(150) NOT NULL,
    phone VARCHAR(40),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS memberships (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_code VARCHAR(40) NOT NULL REFERENCES roles(code),
    warehouse_id UUID NULL, -- scoped warehouse for WAREHOUSE_OPERATOR
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_memberships_tenant_role ON memberships(tenant_id, role_code);

-- 4. Refresh Token Sessions (Rotation & Revocation)
CREATE TABLE IF NOT EXISTS user_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    refresh_token_hash VARCHAR(255) NOT NULL,
    family_id UUID NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ NULL,
    replaced_by_session_id UUID NULL,
    user_agent TEXT,
    ip_address VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id, revoked_at);
CREATE INDEX IF NOT EXISTS idx_user_sessions_family ON user_sessions(family_id);

-- 5. Customers
CREATE TABLE IF NOT EXISTS customers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID NULL REFERENCES users(id) ON DELETE SET NULL,
    company_name VARCHAR(180) NOT NULL,
    contact_name VARCHAR(150) NOT NULL,
    contact_email VARCHAR(255) NOT NULL,
    contact_phone VARCHAR(40),
    billing_address TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customers_tenant ON customers(tenant_id);
CREATE INDEX IF NOT EXISTS idx_customers_user ON customers(user_id);

-- 6. Warehouses
CREATE TABLE IF NOT EXISTS warehouses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    code VARCHAR(40) NOT NULL,
    name VARCHAR(150) NOT NULL,
    address TEXT NOT NULL,
    city VARCHAR(100) NOT NULL,
    state VARCHAR(80),
    country VARCHAR(80) NOT NULL DEFAULT 'US',
    latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    capacity_pallets INTEGER NOT NULL DEFAULT 500 CHECK (capacity_pallets >= 0),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, code)
);

CREATE INDEX IF NOT EXISTS idx_warehouses_tenant ON warehouses(tenant_id);

-- 7. Drivers
CREATE TABLE IF NOT EXISTS drivers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID NULL REFERENCES users(id) ON DELETE SET NULL,
    employee_code VARCHAR(40) NOT NULL,
    full_name VARCHAR(150) NOT NULL,
    phone VARCHAR(40) NOT NULL,
    license_number VARCHAR(80) NOT NULL,
    license_class VARCHAR(30) NOT NULL DEFAULT 'CDL-B',
    availability_status VARCHAR(30) NOT NULL DEFAULT 'AVAILABLE'
        CHECK (availability_status IN ('AVAILABLE', 'ON_DUTY', 'OFF_DUTY', 'SUSPENDED')),
    on_time_rate DOUBLE PRECISION NOT NULL DEFAULT 96.5 CHECK (on_time_rate BETWEEN 0 AND 100),
    total_deliveries INTEGER NOT NULL DEFAULT 0 CHECK (total_deliveries >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, employee_code),
    UNIQUE (tenant_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_drivers_tenant_avail ON drivers(tenant_id, availability_status);

-- 8. Vehicles & Capacity
CREATE TABLE IF NOT EXISTS vehicles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    home_warehouse_id UUID NULL REFERENCES warehouses(id) ON DELETE SET NULL,
    plate_number VARCHAR(40) NOT NULL,
    vin VARCHAR(64) NOT NULL,
    vehicle_type VARCHAR(40) NOT NULL CHECK (vehicle_type IN ('CARGO_VAN', 'BOX_TRUCK', 'REEFER_TRUCK', 'SEMI_TRAILER')),
    make_model VARCHAR(120) NOT NULL,
    max_weight_kg DOUBLE PRECISION NOT NULL CHECK (max_weight_kg > 0),
    max_volume_m3 DOUBLE PRECISION NOT NULL CHECK (max_volume_m3 > 0),
    status VARCHAR(30) NOT NULL DEFAULT 'AVAILABLE'
        CHECK (status IN ('AVAILABLE', 'ASSIGNED', 'IN_TRANSIT', 'MAINTENANCE', 'RETIRED')),
    last_service_date DATE NULL,
    next_service_date DATE NULL,
    odometer_km DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (odometer_km >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, plate_number),
    UNIQUE (tenant_id, vin)
);

CREATE INDEX IF NOT EXISTS idx_vehicles_tenant_status ON vehicles(tenant_id, status);

-- 9. Maintenance Records
CREATE TABLE IF NOT EXISTS maintenance_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    maintenance_type VARCHAR(50) NOT NULL CHECK (maintenance_type IN ('ROUTINE_SERVICE', 'TIRE_REPLACEMENT', 'BRAKE_INSPECTION', 'ENGINE_REPAIR', 'REEFER_CALIBRATION')),
    status VARCHAR(30) NOT NULL DEFAULT 'SCHEDULED'
        CHECK (status IN ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
    scheduled_date DATE NOT NULL,
    completed_date DATE NULL,
    description TEXT NOT NULL,
    cost_usd NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    blocks_availability BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_maintenance_vehicle ON maintenance_records(tenant_id, vehicle_id, status);
