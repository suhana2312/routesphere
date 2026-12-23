# RouteSphere Role-Permission Matrix

All permissions are enforced **server-side** in Express (`services/api/src/middleware/auth.ts`) and FastAPI (`services/tracking-service`, `services/ai-service`) with strict **tenant isolation** (`tenant_id`) and **resource-level ownership** checks.

| Capability / Resource | Dispatcher | Driver | Warehouse Operator | Customer | Fleet Admin |
|---|---|---|---|---|---|
| View tenant dashboard metrics | Yes | Own summary | Warehouse summary | No | Yes |
| Create / edit / cancel shipments | Yes | No | No | No | View |
| View shipments | All in tenant | **Assigned only** | **Permitted warehouse only** | **Own shipments only** | All in tenant |
| Assign / reassign driver & vehicle | Yes | No | No | No | Yes |
| Update pickup / transit / delivery status | Yes | **Assigned only** (authorized transitions) | Loading / handover only | No | No |
| Upload Proof of Delivery (POD) | Yes | **Assigned only** | No | No | View |
| View Proof of Delivery (POD) | Yes | Own deliveries | Warehouse handovers | **Own shipments only** | Yes |
| Manage vehicles & capacity | View | View assigned | No | No | **Full CRUD** |
| Manage drivers & profiles | View | Own profile | No | No | **Full CRUD** |
| Manage maintenance schedules | View | No | No | No | **Full CRUD** |
| Plan & optimize routes | **Yes** | View assigned | No | No | View |
| Submit simulated GPS events | Yes (demo env) | **Assigned vehicle only** | No | No | Yes (demo env) |
| View full GPS event history | Yes | Assigned trips | No | **Blocked (ETA/map summary only)** | Yes |
| View audit logs & failed jobs | No | No | No | No | **Yes** |
| Manage users & system settings | No | No | No | No | **Yes** |
| AI Assistant (grounded Q&A) | Tenant-scoped | Assigned-scoped | Warehouse-scoped | Own-shipment-scoped | Tenant-scoped |
| Approve AI Agent write actions | **Yes (dispatch)** | No | No | No | **Yes** |
