"""The shape of a tool's parameters."""


def object_schema(properties: dict) -> dict:
    """An object that must have every one of these properties, and no other."""
    return {"type": "object", "required": list(properties), "additionalProperties": False, "properties": properties}
