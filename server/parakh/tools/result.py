def ok(data):
    return {"ok": True, "data": data}


def fail(error):
    return {"ok": False, "error": error}
