from datetime import datetime
from typing import Annotated, Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

DeviceId = Annotated[str, Field(pattern=r"^[A-Za-z0-9_-]{1,64}$")]


class Telemetry(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    protocol_version: Literal[1]
    device_id: DeviceId
    firmware_version: str = Field(min_length=1, max_length=32)
    boot_id: DeviceId
    sequence: int = Field(ge=0, le=2147483647)
    uptime_ms: int = Field(ge=0)
    measured_at: AwareDatetime | None = None
    sensors: dict[str, float | bool | str | None] = Field(max_length=36)
    irrigation: dict[str, float | bool | str | None] = Field(max_length=36)
    configuration: dict[str, float | bool | str | None] = Field(default_factory=dict, max_length=36)
    network: dict[str, float | bool | str | None] = Field(default_factory=dict, max_length=24)


def telemetry_for_topic(topic: str, payload: bytes):
    if len(payload) > 8192:
        raise ValueError("Telemetry exceeds size limit")
    parts = topic.split("/")
    if len(parts) != 5 or parts[:3] != ["siqaya", "v1", "devices"] or parts[-1] != "telemetry":
        raise ValueError("Unexpected telemetry topic")
    message = Telemetry.model_validate_json(payload)
    if message.device_id != parts[3]:
        raise ValueError("Device identifier differs from authenticated topic")
    return message
