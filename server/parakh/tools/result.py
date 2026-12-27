def ok(data: object) -> dict:
    return {"ok": True, "data": data}


def fail(error: str) -> dict:
    return {"ok": False, "error": error}
