"""What the app must know about each vehicle type. Plain Python, without web or database code.

To add a type, write one more VehicleType below. The rest of the code never asks "is it an e-bike?".
"""

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Literal

type VehicleStatus = Literal[
    "parked", "idle", "to_pickup", "in_delivery", "returning", "charging", "in_repair", "unknown"
]
type Facts = list[tuple[str, str]]  # label and value, ready to show


@dataclass(frozen=True)
class VehicleType:
    id: str
    label: str
    # The tracker's own status words, translated to ours. This is the only place that knows them.
    statuses: dict[str, VehicleStatus]
    facts: Callable[[dict[str, Any]], Facts]

    def status(self, tracker_status: str) -> VehicleStatus:
        return self.statuses.get(tracker_status, "unknown")


def number(sensors: dict[str, Any], key: str, unit: str) -> str | None:
    """A sensor value as text, or None if the tracker did not send a proper number."""
    value = sensors.get(key)
    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    return f"{value:g} {unit}"


def ebike_facts(sensors: dict[str, Any]) -> Facts:
    rows = [
        ("Load", number(sensors, "load_kg", "kg")),
        ("Battery temperature", number(sensors, "battery_temp_c", "°C")),
    ]
    return [(label, value) for label, value in rows if value is not None]


def reefer_facts(sensors: dict[str, Any]) -> Facts:
    fridge = number(sensors, "fridge_temp_c", "°C") if sensors.get("fridge_on") else "Off"
    rows = [
        ("Fridge", fridge),
        ("Cargo temperature", number(sensors, "cargo_temp_c", "°C")),
        ("Load", number(sensors, "load_kg", "kg")),
        ("Cargo door", "Open" if sensors.get("door_open") else "Closed"),
    ]
    return [(label, value) for label, value in rows if value is not None]


VEHICLE_TYPES = {
    t.id: t
    for t in (
        VehicleType(
            id="ebike",
            label="E-bike",
            statuses={
                "parked": "parked",
                "waiting": "idle",
                "packing": "to_pickup",
                "riding": "in_delivery",
                "handover": "in_delivery",
                "returning": "returning",
                "swapping": "charging",
                "broken_down": "in_repair",
            },
            facts=ebike_facts,
        ),
        VehicleType(
            id="reefer",
            label="Refrigerated EV",
            statuses={
                "parked": "parked",
                "charging": "charging",
                "loading": "to_pickup",
                "driving": "in_delivery",
                "delivering": "in_delivery",
                "returning": "returning",
                "stranded": "in_repair",
            },
            facts=reefer_facts,
        ),
    )
}
