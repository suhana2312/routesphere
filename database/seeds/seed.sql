-- =============================================================================
-- RouteSphere Synthetic Demonstration Seed Data
-- All identities, vehicles, shipments, and GPS coordinates are 100% synthetic.
-- Demo password for all accounts: DemoPass123!
-- =============================================================================

-- Tenants
INSERT INTO tenants (id, name, slug, status) VALUES
    ('11111111-1111-1111-1111-111111111111', 'Apex Freight Corp', 'apex-freight', 'ACTIVE'),
    ('22222222-2222-2222-2222-222222222222', 'MetroLine Logistics', 'metroline-logistics', 'ACTIVE')
ON CONFLICT (id) DO NOTHING;

-- Users (Password hash below is bcrypt for 'DemoPass123!')
INSERT INTO users (id, email, password_hash, full_name, phone) VALUES
    ('aaaaaaaa-0001-0001-0001-000000000001', 'dispatcher@apexfreight.demo', '$2a$10$8K1p/a0dL1LXMIgoEDFrwOfMQ1l7v1qR8lN2q8xYzR8sF8v8v8v8e', 'Elena Vance', '+1-555-0101'),
    ('aaaaaaaa-0001-0001-0001-000000000002', 'driver1@apexfreight.demo', '$2a$10$8K1p/a0dL1LXMIgoEDFrwOfMQ1l7v1qR8lN2q8xYzR8sF8v8v8v8e', 'Marcus Cole', '+1-555-0102'),
    ('aaaaaaaa-0001-0001-0001-000000000003', 'driver2@apexfreight.demo', '$2a$10$8K1p/a0dL1LXMIgoEDFrwOfMQ1l7v1qR8lN2q8xYzR8sF8v8v8v8e', 'Priya Nair', '+1-555-0103'),
    ('aaaaaaaa-0001-0001-0001-000000000004', 'warehouse@apexfreight.demo', '$2a$10$8K1p/a0dL1LXMIgoEDFrwOfMQ1l7v1qR8lN2q8xYzR8sF8v8v8v8e', 'Derrick Shaw', '+1-555-0104'),
    ('aaaaaaaa-0001-0001-0001-000000000005', 'customer@apexfreight.demo', '$2a$10$8K1p/a0dL1LXMIgoEDFrwOfMQ1l7v1qR8lN2q8xYzR8sF8v8v8v8e', 'Claire Bennett', '+1-555-0105'),
    ('aaaaaaaa-0001-0001-0001-000000000006', 'admin@apexfreight.demo', '$2a$10$8K1p/a0dL1LXMIgoEDFrwOfMQ1l7v1qR8lN2q8xYzR8sF8v8v8v8e', 'Victor Reyes', '+1-555-0106'),
    ('bbbbbbbb-0002-0002-0002-000000000001', 'dispatcher@metroline.demo', '$2a$10$8K1p/a0dL1LXMIgoEDFrwOfMQ1l7v1qR8lN2q8xYzR8sF8v8v8v8e', 'Hannah Kim', '+1-555-0201')
ON CONFLICT (id) DO NOTHING;

-- Warehouses
INSERT INTO warehouses (id, tenant_id, code, name, address, city, state, country, latitude, longitude, capacity_pallets) VALUES
    ('33333333-0001-0001-0001-000000000001', '11111111-1111-1111-1111-111111111111', 'ORD-HUB-01', 'Chicago Central Hub', '1400 W Industrial Pkwy, Chicago, IL', 'Chicago', 'IL', 'US', 41.8781, -87.6298, 1200),
    ('33333333-0001-0001-0001-000000000002', '11111111-1111-1111-1111-111111111111', 'MKE-DEP-02', 'Milwaukee North Depot', '820 E Harbor Rd, Milwaukee, WI', 'Milwaukee', 'WI', 'US', 43.0389, -87.9065, 650),
    ('33333333-0002-0002-0002-000000000001', '22222222-2222-2222-2222-222222222222', 'AUS-HUB-01', 'Austin Logistics Center', '4500 S Congress Ave, Austin, TX', 'Austin', 'TX', 'US', 30.2672, -97.7431, 900)
ON CONFLICT (id) DO NOTHING;

-- Memberships
INSERT INTO memberships (tenant_id, user_id, role_code, warehouse_id) VALUES
    ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0001-0001-0001-000000000001', 'DISPATCHER', NULL),
    ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0001-0001-0001-000000000002', 'DRIVER', NULL),
    ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0001-0001-0001-000000000003', 'DRIVER', NULL),
    ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0001-0001-0001-000000000004', 'WAREHOUSE_OPERATOR', '33333333-0001-0001-0001-000000000001'),
    ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0001-0001-0001-000000000005', 'CUSTOMER', NULL),
    ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0001-0001-0001-000000000006', 'FLEET_ADMIN', NULL),
    ('22222222-2222-2222-2222-222222222222', 'bbbbbbbb-0002-0002-0002-000000000001', 'DISPATCHER', NULL)
ON CONFLICT (tenant_id, user_id) DO NOTHING;

-- Customers
INSERT INTO customers (id, tenant_id, user_id, company_name, contact_name, contact_email, contact_phone, billing_address) VALUES
    ('44444444-0001-0001-0001-000000000001', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0001-0001-0001-000000000005', 'NorthStar Retail Group', 'Claire Bennett', 'customer@apexfreight.demo', '+1-555-0105', '200 N Michigan Ave, Chicago, IL'),
    ('44444444-0001-0001-0001-000000000002', '11111111-1111-1111-1111-111111111111', NULL, 'Great Lakes Medical Supply', 'Owen Patel', 'receiving@glmedical.demo', '+1-555-0199', '950 W Wisconsin Ave, Milwaukee, WI'),
    ('44444444-0002-0002-0002-000000000001', '22222222-2222-2222-2222-222222222222', NULL, 'LoneStar Manufacturing', 'Samira Al-Mansoor', 'ops@lonestar.demo', '+1-555-0299', '1100 Congress Ave, Austin, TX')
ON CONFLICT (id) DO NOTHING;

-- Drivers
INSERT INTO drivers (id, tenant_id, user_id, employee_code, full_name, phone, license_number, license_class, availability_status, on_time_rate, total_deliveries) VALUES
    ('55555555-0001-0001-0001-000000000001', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0001-0001-0001-000000000002', 'DRV-101', 'Marcus Cole', '+1-555-0102', 'IL-CDL-88421', 'CDL-A', 'ON_DUTY', 97.4, 142),
    ('55555555-0001-0001-0001-000000000002', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0001-0001-0001-000000000003', 'DRV-102', 'Priya Nair', '+1-555-0103', 'IL-CDL-99104', 'CDL-B', 'AVAILABLE', 98.8, 98),
    ('55555555-0001-0001-0001-000000000003', '11111111-1111-1111-1111-111111111111', NULL, 'DRV-103', 'Lucas Meyer', '+1-555-0144', 'WI-CDL-44120', 'CDL-B', 'AVAILABLE', 94.2, 61),
    ('55555555-0002-0002-0002-000000000001', '22222222-2222-2222-2222-222222222222', NULL, 'DRV-201', 'Mateo Silva', '+1-555-0244', 'TX-CDL-77211', 'CDL-A', 'AVAILABLE', 95.0, 50)
ON CONFLICT (id) DO NOTHING;

-- Vehicles
INSERT INTO vehicles (id, tenant_id, home_warehouse_id, plate_number, vin, vehicle_type, make_model, max_weight_kg, max_volume_m3, status, last_service_date, next_service_date, odometer_km) VALUES
    ('66666666-0001-0001-0001-000000000001', '11111111-1111-1111-1111-111111111111', '33333333-0001-0001-0001-000000000001', 'APX-TRK-01', '1HGCM82633A004351', 'BOX_TRUCK', 'Isuzu NPR-HD 2024', 4500, 28, 'IN_TRANSIT', '2026-10-15', '2027-01-15', 42150),
    ('66666666-0001-0001-0001-000000000002', '11111111-1111-1111-1111-111111111111', '33333333-0001-0001-0001-000000000001', 'APX-VAN-02', '1HGCM82633A004352', 'CARGO_VAN', 'Ford E-Transit 2025', 1800, 12, 'AVAILABLE', '2026-11-01', '2027-02-01', 18400),
    ('66666666-0001-0001-0001-000000000003', '11111111-1111-1111-1111-111111111111', '33333333-0001-0001-0001-000000000002', 'APX-RFR-03', '1HGCM82633A004353', 'REEFER_TRUCK', 'Freightliner M2 106', 7500, 42, 'MAINTENANCE', '2026-08-20', '2026-12-24', 88320),
    ('66666666-0002-0002-0002-000000000001', '22222222-2222-2222-2222-222222222222', '33333333-0002-0002-0002-000000000001', 'MTL-TRK-01', '2HGCM82633A009901', 'BOX_TRUCK', 'Hino L6 2024', 5000, 32, 'AVAILABLE', '2026-11-10', '2027-02-10', 25100)
ON CONFLICT (id) DO NOTHING;

-- Maintenance Records
INSERT INTO maintenance_records (id, tenant_id, vehicle_id, maintenance_type, status, scheduled_date, description, cost_usd, blocks_availability) VALUES
    ('77777777-0001-0001-0001-000000000001', '11111111-1111-1111-1111-111111111111', '66666666-0001-0001-0001-000000000003', 'REEFER_CALIBRATION', 'IN_PROGRESS', '2026-12-23', 'Refrigeration compressor calibration and brake pad replacement', 1250.00, TRUE)
ON CONFLICT (id) DO NOTHING;

-- Shipments (Covering multiple lifecycle states & delayed shipment)
INSERT INTO shipments (id, tenant_id, tracking_number, customer_id, warehouse_id, status, priority, pickup_address, pickup_lat, pickup_lng, delivery_address, delivery_lat, delivery_lng, total_weight_kg, total_volume_m3, window_start, window_end, estimated_arrival_at, is_delayed, delay_reason, shipping_label_code) VALUES
    ('88888888-0001-0001-0001-000000000001', '11111111-1111-1111-1111-111111111111', 'RS-2026-1001', '44444444-0001-0001-0001-000000000001', '33333333-0001-0001-0001-000000000001', 'IN_TRANSIT', 'HIGH', '1400 W Industrial Pkwy, Chicago, IL', 41.8781, -87.6298, '200 N Michigan Ave, Chicago, IL', 41.8858, -87.6244, 420, 3.2, NOW() - INTERVAL '2 hours', NOW() + INTERVAL '2 hours', NOW() + INTERVAL '45 minutes', TRUE, 'Heavy urban corridor congestion on I-90', 'LBL-RS-2026-1001'),
    ('88888888-0001-0001-0001-000000000002', '11111111-1111-1111-1111-111111111111', 'RS-2026-1002', '44444444-0001-0001-0001-000000000002', '33333333-0001-0001-0001-000000000001', 'READY_FOR_DISPATCH', 'URGENT', '1400 W Industrial Pkwy, Chicago, IL', 41.8781, -87.6298, '950 W Wisconsin Ave, Milwaukee, WI', 43.0389, -87.9230, 850, 5.5, NOW() + INTERVAL '1 hour', NOW() + INTERVAL '6 hours', NULL, FALSE, NULL, 'LBL-RS-2026-1002'),
    ('88888888-0001-0001-0001-000000000003', '11111111-1111-1111-1111-111111111111', 'RS-2026-1003', '44444444-0001-0001-0001-000000000001', '33333333-0001-0001-0001-000000000001', 'DELIVERED', 'STANDARD', '1400 W Industrial Pkwy, Chicago, IL', 41.8781, -87.6298, '500 W Madison St, Chicago, IL', 41.8820, -87.6400, 180, 1.4, NOW() - INTERVAL '1 day', NOW() - INTERVAL '18 hours', NOW() - INTERVAL '19 hours', FALSE, NULL, 'LBL-RS-2026-1003'),
    ('88888888-0002-0002-0002-000000000001', '22222222-2222-2222-2222-222222222222', 'RS-2026-2001', '44444444-0002-0002-0002-000000000001', '33333333-0002-0002-0002-000000000001', 'CREATED', 'STANDARD', '4500 S Congress Ave, Austin, TX', 30.2672, -97.7431, '1100 Congress Ave, Austin, TX', 30.2729, -97.7418, 300, 2.0, NOW() + INTERVAL '2 hours', NOW() + INTERVAL '8 hours', NULL, FALSE, NULL, 'LBL-RS-2026-2001')
ON CONFLICT (id) DO NOTHING;

-- Active Assignment for Shipment RS-2026-1001
INSERT INTO dispatch_assignments (id, tenant_id, shipment_id, vehicle_id, driver_id, status, acknowledged_at) VALUES
    ('99999999-0001-0001-0001-000000000001', '11111111-1111-1111-1111-111111111111', '88888888-0001-0001-0001-000000000001', '66666666-0001-0001-0001-000000000001', '55555555-0001-0001-0001-000000000001', 'ACKNOWLEDGED', NOW() - INTERVAL '1 hour')
ON CONFLICT (id) DO NOTHING;

-- Delay Alert for RS-2026-1001
INSERT INTO delay_alerts (id, tenant_id, shipment_id, severity, delay_minutes, reason, status) VALUES
    ('dddddddd-0001-0001-0001-000000000001', '11111111-1111-1111-1111-111111111111', '88888888-0001-0001-0001-000000000001', 'HIGH', 35, 'Heavy urban corridor congestion on I-90; ETA exceeds delivery window', 'OPEN')
ON CONFLICT (id) DO NOTHING;

-- Proof of Delivery for RS-2026-1003
INSERT INTO proof_of_delivery (id, tenant_id, shipment_id, driver_id, recipient_name, signature_data, notes, delivered_at) VALUES
    ('eeeeeeee-0001-0001-0001-000000000001', '11111111-1111-1111-1111-111111111111', '88888888-0001-0001-0001-000000000003', '55555555-0001-0001-0001-000000000001', 'Claire Bennett', 'SIG_SYNTHETIC_CLAIRE_BENNETT', 'Left at Dock B with signed manifest', NOW() - INTERVAL '19 hours')
ON CONFLICT (id) DO NOTHING;

-- Initial GPS Position for APX-TRK-01
INSERT INTO gps_events (tenant_id, event_id, vehicle_id, assignment_id, shipment_id, latitude, longitude, speed_kmh, heading_deg, accuracy_m, sequence_num, event_timestamp, is_simulated, payload_hash) VALUES
    ('11111111-1111-1111-1111-111111111111', 'seed-evt-1001', '66666666-0001-0001-0001-000000000001', '99999999-0001-0001-0001-000000000001', '88888888-0001-0001-0001-000000000001', 41.8805, -87.6280, 42.5, 35.0, 5.0, 1, NOW() - INTERVAL '5 minutes', TRUE, 'seedhash1001')
ON CONFLICT (tenant_id, event_id) DO NOTHING;

INSERT INTO latest_vehicle_positions (vehicle_id, tenant_id, last_event_id, shipment_id, latitude, longitude, speed_kmh, heading_deg, event_timestamp, received_at, remaining_distance_km, eta_minutes, eta_calculated_at, is_simulated) VALUES
    ('66666666-0001-0001-0001-000000000001', '11111111-1111-1111-1111-111111111111', 'seed-evt-1001', '88888888-0001-0001-0001-000000000001', 41.8805, -87.6280, 42.5, 35.0, NOW() - INTERVAL '5 minutes', NOW() - INTERVAL '5 minutes', 1.2, 8.5, NOW() - INTERVAL '5 minutes', TRUE)
ON CONFLICT (vehicle_id) DO NOTHING;

-- Approved AI Knowledge Documents
INSERT INTO knowledge_documents (id, tenant_id, source_type, source_ref, title, content, content_hash, allowed_roles) VALUES
    ('ffffffff-0001-0001-0001-000000000001', '11111111-1111-1111-1111-111111111111', 'SHIPMENT_SOP', 'sop/delay-escalation-v1', 'Delayed Shipment Escalation SOP', 'When a shipment ETA exceeds its delivery window by more than 15 minutes, dispatchers must inspect current vehicle telemetry, verify if an available backup vehicle within capacity exists, and either notify the customer or propose a safe reassignment.', 'hash_sop_delay_v1', ARRAY['DISPATCHER', 'FLEET_ADMIN']),
    ('ffffffff-0001-0001-0001-000000000002', '11111111-1111-1111-1111-111111111111', 'FLEET_MANUAL', 'manual/maintenance-lock-v1', 'Vehicle Maintenance Lock Policy', 'Vehicles in MAINTENANCE status or with an active blocks_availability maintenance record cannot be assigned to any shipment or route plan.', 'hash_manual_maint_v1', ARRAY['DISPATCHER', 'FLEET_ADMIN', 'DRIVER'])
ON CONFLICT (id) DO NOTHING;

-- =============================================================================
-- Extended Synthetic Demonstration Data (Additional Customers, Fleet, Shipments)
-- =============================================================================

-- Additional Customers (Tenant 1)
INSERT INTO customers (id, tenant_id, user_id, company_name, contact_name, contact_email, contact_phone, billing_address) VALUES
    ('44444444-0001-0001-0001-000000000003', '11111111-1111-1111-1111-111111111111', NULL, 'Midwest Pharma Logistics', 'Dr. Nina Kapoor', 'dispatch@midwestpharma.demo', '+1-555-0177', '300 E Randolph St, Chicago, IL'),
    ('44444444-0001-0001-0001-000000000004', '11111111-1111-1111-1111-111111111111', NULL, 'Lakefront Electronics', 'Daniel Cho', 'receiving@lakefrontelec.demo', '+1-555-0188', '1800 N Clybourn Ave, Chicago, IL')
ON CONFLICT (id) DO NOTHING;

-- Additional Drivers (Tenant 1)
INSERT INTO drivers (id, tenant_id, user_id, employee_code, full_name, phone, license_number, license_class, availability_status, on_time_rate, total_deliveries) VALUES
    ('55555555-0001-0001-0001-000000000004', '11111111-1111-1111-1111-111111111111', NULL, 'DRV-104', 'Sofia Alvarez', '+1-555-0155', 'IL-CDL-55219', 'CDL-A', 'AVAILABLE', 99.1, 115),
    ('55555555-0001-0001-0001-000000000005', '11111111-1111-1111-1111-111111111111', NULL, 'DRV-105', 'Liam OConnor', '+1-555-0166', 'IL-CDL-66320', 'CDL-B', 'ON_DUTY', 95.8, 74)
ON CONFLICT (id) DO NOTHING;

-- Additional Vehicles (Tenant 1)
INSERT INTO vehicles (id, tenant_id, home_warehouse_id, plate_number, vin, vehicle_type, make_model, max_weight_kg, max_volume_m3, status, last_service_date, next_service_date, odometer_km) VALUES
    ('66666666-0001-0001-0001-000000000004', '11111111-1111-1111-1111-111111111111', '33333333-0001-0001-0001-000000000001', 'APX-SEM-04', '1HGCM82633A004354', 'SEMI_TRAILER', 'Freightliner Cascadia 2025', 18000, 85, 'AVAILABLE', '2026-11-18', '2027-02-18', 61200),
    ('66666666-0001-0001-0001-000000000005', '11111111-1111-1111-1111-111111111111', '33333333-0001-0001-0001-000000000001', 'APX-VAN-05', '1HGCM82633A004355', 'CARGO_VAN', 'Mercedes Sprinter 2025', 2200, 14, 'ASSIGNED', '2026-10-30', '2027-01-30', 22400),
    ('66666666-0001-0001-0001-000000000006', '11111111-1111-1111-1111-111111111111', '33333333-0001-0001-0001-000000000002', 'APX-TRK-06', '1HGCM82633A004356', 'BOX_TRUCK', 'Hino XL7 2024', 6000, 34, 'AVAILABLE', '2026-12-01', '2027-03-01', 14800)
ON CONFLICT (id) DO NOTHING;

-- Additional Maintenance Record (Scheduled, non-blocking future inspection)
INSERT INTO maintenance_records (id, tenant_id, vehicle_id, maintenance_type, status, scheduled_date, description, cost_usd, blocks_availability) VALUES
    ('77777777-0001-0001-0001-000000000002', '11111111-1111-1111-1111-111111111111', '66666666-0001-0001-0001-000000000001', 'BRAKE_INSPECTION', 'COMPLETED', '2026-10-15', 'Routine 40,000 km brake pad and rotor inspection', 480.00, FALSE)
ON CONFLICT (id) DO NOTHING;

-- Additional Shipments across all lifecycle states
INSERT INTO shipments (id, tenant_id, tracking_number, customer_id, warehouse_id, status, priority, pickup_address, pickup_lat, pickup_lng, delivery_address, delivery_lat, delivery_lng, total_weight_kg, total_volume_m3, window_start, window_end, estimated_arrival_at, delivered_at, is_delayed, delay_reason, shipping_label_code) VALUES
    ('88888888-0001-0001-0001-000000000004', '11111111-1111-1111-1111-111111111111', 'RS-2026-1004', '44444444-0001-0001-0001-000000000003', '33333333-0001-0001-0001-000000000001', 'ASSIGNED', 'HIGH', '1400 W Industrial Pkwy, Chicago, IL', 41.8781, -87.6298, '300 E Randolph St, Chicago, IL', 41.8844, -87.6203, 600, 4.0, NOW() + INTERVAL '30 minutes', NOW() + INTERVAL '4 hours', NOW() + INTERVAL '2 hours', NULL, FALSE, NULL, 'LBL-RS-2026-1004'),
    ('88888888-0001-0001-0001-000000000005', '11111111-1111-1111-1111-111111111111', 'RS-2026-1005', '44444444-0001-0001-0001-000000000004', '33333333-0001-0001-0001-000000000001', 'OUT_FOR_DELIVERY', 'URGENT', '1400 W Industrial Pkwy, Chicago, IL', 41.8781, -87.6298, '1800 N Clybourn Ave, Chicago, IL', 41.9142, -87.6548, 320, 2.2, NOW() - INTERVAL '3 hours', NOW() + INTERVAL '20 minutes', NOW() + INTERVAL '40 minutes', NULL, TRUE, 'Bridge construction detour on Clybourn', 'LBL-RS-2026-1005'),
    ('88888888-0001-0001-0001-000000000006', '11111111-1111-1111-1111-111111111111', 'RS-2026-1006', '44444444-0001-0001-0001-000000000001', '33333333-0001-0001-0001-000000000001', 'PICKED_UP', 'STANDARD', '1400 W Industrial Pkwy, Chicago, IL', 41.8781, -87.6298, '600 E Grand Ave, Chicago, IL', 41.8917, -87.6043, 540, 3.8, NOW(), NOW() + INTERVAL '5 hours', NOW() + INTERVAL '2 hours', NULL, FALSE, NULL, 'LBL-RS-2026-1006'),
    ('88888888-0001-0001-0001-000000000007', '11111111-1111-1111-1111-111111111111', 'RS-2026-1007', '44444444-0001-0001-0001-000000000002', '33333333-0001-0001-0001-000000000002', 'FAILED_DELIVERY', 'HIGH', '820 E Harbor Rd, Milwaukee, WI', 43.0389, -87.9065, '950 W Wisconsin Ave, Milwaukee, WI', 43.0389, -87.9230, 210, 1.5, NOW() - INTERVAL '6 hours', NOW() - INTERVAL '2 hours', NULL, NULL, TRUE, 'Recipient loading dock closed upon arrival', 'LBL-RS-2026-1007'),
    ('88888888-0001-0001-0001-000000000008', '11111111-1111-1111-1111-111111111111', 'RS-2026-1008', '44444444-0001-0001-0001-000000000003', '33333333-0001-0001-0001-000000000001', 'CREATED', 'LOW', '1400 W Industrial Pkwy, Chicago, IL', 41.8781, -87.6298, '820 E Harbor Rd, Milwaukee, WI', 43.0389, -87.9065, 900, 6.0, NOW() + INTERVAL '4 hours', NOW() + INTERVAL '12 hours', NULL, NULL, FALSE, NULL, 'LBL-RS-2026-1008'),
    ('88888888-0001-0001-0001-000000000009', '11111111-1111-1111-1111-111111111111', 'RS-2026-1009', '44444444-0001-0001-0001-000000000004', '33333333-0001-0001-0001-000000000001', 'DELIVERED', 'STANDARD', '1400 W Industrial Pkwy, Chicago, IL', 41.8781, -87.6298, '1800 N Clybourn Ave, Chicago, IL', 41.9142, -87.6548, 410, 2.9, NOW() - INTERVAL '2 days', NOW() - INTERVAL '40 hours', NOW() - INTERVAL '41 hours', NOW() - INTERVAL '41 hours', FALSE, NULL, 'LBL-RS-2026-1009'),
    ('88888888-0001-0001-0001-000000000010', '11111111-1111-1111-1111-111111111111', 'RS-2026-1010', '44444444-0001-0001-0001-000000000001', '33333333-0001-0001-0001-000000000001', 'READY_FOR_DISPATCH', 'HIGH', '1400 W Industrial Pkwy, Chicago, IL', 41.8781, -87.6298, '233 S Wacker Dr, Chicago, IL', 41.8789, -87.6359, 1200, 8.5, NOW() + INTERVAL '1 hour', NOW() + INTERVAL '7 hours', NULL, NULL, FALSE, NULL, 'LBL-RS-2026-1010')
ON CONFLICT (id) DO NOTHING;

-- Assignment for RS-2026-1004 (APX-VAN-05 / Liam OConnor)
INSERT INTO dispatch_assignments (id, tenant_id, shipment_id, vehicle_id, driver_id, status) VALUES
    ('99999999-0001-0001-0001-000000000002', '11111111-1111-1111-1111-111111111111', '88888888-0001-0001-0001-000000000004', '66666666-0001-0001-0001-000000000005', '55555555-0001-0001-0001-000000000005', 'ACTIVE')
ON CONFLICT (id) DO NOTHING;

-- Additional Delay Alert & POD
INSERT INTO delay_alerts (id, tenant_id, shipment_id, severity, delay_minutes, reason, status) VALUES
    ('dddddddd-0001-0001-0001-000000000002', '11111111-1111-1111-1111-111111111111', '88888888-0001-0001-0001-000000000005', 'MEDIUM', 20, 'Bridge construction detour on Clybourn', 'OPEN')
ON CONFLICT (id) DO NOTHING;

INSERT INTO proof_of_delivery (id, tenant_id, shipment_id, driver_id, recipient_name, signature_data, notes, delivered_at) VALUES
    ('eeeeeeee-0001-0001-0001-000000000002', '11111111-1111-1111-1111-111111111111', '88888888-0001-0001-0001-000000000009', '55555555-0001-0001-0001-000000000002', 'Daniel Cho', 'SIG_SYNTHETIC_DANIEL_CHO', 'Received in good condition at North Dock', NOW() - INTERVAL '41 hours')
ON CONFLICT (id) DO NOTHING;

-- Additional Notifications
INSERT INTO notifications (tenant_id, user_id, shipment_id, event_type, channel, title, message, dedup_key) VALUES
    ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0001-0001-0001-000000000001', '88888888-0001-0001-0001-000000000001', 'SHIPMENT_DELAYED', 'IN_APP', 'Delay Alert: RS-2026-1001', 'ETA exceeds delivery window due to I-90 congestion.', 'seed-notif-delay-1001'),
    ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0001-0001-0001-000000000001', '88888888-0001-0001-0001-000000000007', 'OPERATIONAL_EXCEPTION', 'IN_APP', 'Failed Delivery: RS-2026-1007', 'Recipient loading dock closed upon arrival.', 'seed-notif-fail-1007')
ON CONFLICT (tenant_id, dedup_key) DO NOTHING;
