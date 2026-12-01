from sqlalchemy import select

from .db import DeviceAlert
from .reports import utc_timestamp

ALERT_KINDS = ("emergency_stop", "persistent_fault")


def observe(db, device_id, irrigation, timestamp):
    indicators = {kind: irrigation.get(kind) for kind in ALERT_KINDS}
    indicators = {kind: value for kind, value in indicators.items() if type(value) is bool}
    if not indicators:
        return
    active = {alert.kind: alert for alert in db.scalars(select(DeviceAlert).where(
        DeviceAlert.device_id == device_id, DeviceAlert.resolved_at.is_(None),
        DeviceAlert.kind.in_(indicators),
    ))}
    for kind, reported in indicators.items():
        alert = active.get(kind)
        if reported and alert is None:
            db.add(DeviceAlert(device_id=device_id, kind=kind, opened_at=timestamp))
        elif not reported and alert is not None:
            alert.resolved_at = timestamp


def describe_alert(alert):
    return {
        "id": alert.id, "kind": alert.kind, "opened_at": utc_timestamp(alert.opened_at),
        "resolved_at": utc_timestamp(alert.resolved_at) if alert.resolved_at else None,
        "acknowledged_at": utc_timestamp(alert.acknowledged_at) if alert.acknowledged_at else None,
    }
