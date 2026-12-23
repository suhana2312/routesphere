from __future__ import annotations

from typing import Any, Dict, List
from pydantic import BaseModel


class ToolContract(BaseModel):
    name: str
    description: str
    is_write_tool: bool
    requires_human_approval: bool
    allowed_roles: List[str]
    timeout_seconds: int
    idempotent: bool
    input_schema: Dict[str, Any]
    output_schema: Dict[str, Any]
    error_contract: Dict[str, str]


MCP_TOOLS: List[ToolContract] = [
    ToolContract(
        name="get_shipment_status",
        description="Read authorized shipment status, priority, weight, and delay flag within the caller's tenant.",
        is_write_tool=False,
        requires_human_approval=False,
        allowed_roles=["DISPATCHER", "FLEET_ADMIN", "DRIVER", "WAREHOUSE_OPERATOR", "CUSTOMER"],
        timeout_seconds=5,
        idempotent=True,
        input_schema={
            "type": "object",
            "properties": {"shipment_id": {"type": "string"}, "tenant_id": {"type": "string"}},
            "required": ["shipment_id", "tenant_id"],
            "additionalProperties": False,
        },
        output_schema={
            "type": "object",
            "properties": {
                "shipment_id": {"type": "string"},
                "tracking_number": {"type": "string"},
                "status": {"type": "string"},
                "is_delayed": {"type": "boolean"},
            },
            "required": ["shipment_id", "tracking_number", "status", "is_delayed"],
        },
        error_contract={"403": "FORBIDDEN", "404": "SHIPMENT_NOT_FOUND", "504": "TOOL_TIMEOUT"},
    ),
    ToolContract(
        name="get_authorized_vehicle_position",
        description="Read latest vehicle GPS projection and ETA metadata for authorized dispatchers/admins.",
        is_write_tool=False,
        requires_human_approval=False,
        allowed_roles=["DISPATCHER", "FLEET_ADMIN"],
        timeout_seconds=5,
        idempotent=True,
        input_schema={
            "type": "object",
            "properties": {"vehicle_id": {"type": "string"}, "tenant_id": {"type": "string"}},
            "required": ["vehicle_id", "tenant_id"],
            "additionalProperties": False,
        },
        output_schema={
            "type": "object",
            "properties": {
                "vehicle_id": {"type": "string"},
                "latitude": {"type": "number"},
                "longitude": {"type": "number"},
                "eta_minutes": {"type": ["number", "null"]},
            },
            "required": ["vehicle_id", "latitude", "longitude"],
        },
        error_contract={"403": "FORBIDDEN", "404": "POSITION_NOT_FOUND"},
    ),
    ToolContract(
        name="check_vehicle_availability",
        description="List available vehicles that are not in maintenance and satisfy minimum weight/volume capacity.",
        is_write_tool=False,
        requires_human_approval=False,
        allowed_roles=["DISPATCHER", "FLEET_ADMIN"],
        timeout_seconds=5,
        idempotent=True,
        input_schema={
            "type": "object",
            "properties": {
                "tenant_id": {"type": "string"},
                "min_weight_kg": {"type": "number", "minimum": 0},
                "min_volume_m3": {"type": "number", "minimum": 0},
            },
            "required": ["tenant_id", "min_weight_kg", "min_volume_m3"],
            "additionalProperties": False,
        },
        output_schema={
            "type": "object",
            "properties": {"vehicles": {"type": "array"}},
            "required": ["vehicles"],
        },
        error_contract={"403": "FORBIDDEN"},
    ),
    ToolContract(
        name="propose_shipment_reassignment",
        description="Propose reassigning a delayed shipment to a backup vehicle and driver. Requires human approval.",
        is_write_tool=True,
        requires_human_approval=True,
        allowed_roles=["DISPATCHER", "FLEET_ADMIN"],
        timeout_seconds=10,
        idempotent=True,
        input_schema={
            "type": "object",
            "properties": {
                "shipment_id": {"type": "string"},
                "vehicle_id": {"type": "string"},
                "driver_id": {"type": "string"},
                "reason": {"type": "string"},
            },
            "required": ["shipment_id", "vehicle_id", "driver_id", "reason"],
            "additionalProperties": False,
        },
        output_schema={
            "type": "object",
            "properties": {"approval_id": {"type": "string"}, "status": {"type": "string"}},
            "required": ["approval_id", "status"],
        },
        error_contract={"403": "FORBIDDEN", "409": "CAPACITY_OR_AVAILABILITY_CONFLICT"},
    ),
    ToolContract(
        name="send_approved_delay_notification",
        description="Send a delay notification to the customer after dispatcher approval.",
        is_write_tool=True,
        requires_human_approval=True,
        allowed_roles=["DISPATCHER", "FLEET_ADMIN"],
        timeout_seconds=10,
        idempotent=True,
        input_schema={
            "type": "object",
            "properties": {"shipment_id": {"type": "string"}, "message": {"type": "string"}},
            "required": ["shipment_id", "message"],
            "additionalProperties": False,
        },
        output_schema={
            "type": "object",
            "properties": {"notification_sent": {"type": "boolean"}},
            "required": ["notification_sent"],
        },
        error_contract={"403": "FORBIDDEN"},
    ),
]


def validate_tool_access(tool_name: str, role: str) -> ToolContract:
    for t in MCP_TOOLS:
        if t.name == tool_name:
            if role not in t.allowed_roles:
                raise PermissionError(f"Role {role} is not permitted to invoke tool {tool_name}")
            return t
    raise ValueError(f"Unknown or non-allowlisted tool: {tool_name}")
