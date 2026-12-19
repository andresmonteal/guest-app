import base64
import json

import azure.functions as func
from core import handle


def storage():
    from firestore_store import storage as get_store
    return get_store()


def authorized(headers):
    try:
        p = json.loads(base64.b64decode(headers["x-ms-client-principal"]))
        return bool(p["userId"] and "host" in p["userRoles"] and "authenticated" in p["userRoles"])
    except Exception:
        return False


def registration(req: func.HttpRequest):
    try:
        if req.headers.get("content-type", "").split(";")[0] != "application/json" or len(req.get_body()) > 500000:
            raise ValueError()
        data = req.get_json()
        host = authorized(req.headers)
        if isinstance(data, dict) and data.get("action") not in ("open", "submit") and not host:
            return func.HttpResponse(json.dumps({"error":"Acceso restringido."}), status_code=403, mimetype="application/json", headers={"Cache-Control":"no-store"})
        status, body = handle(storage(), data, host)
    except ValueError:
        status, body = 400, {"error": "Datos inválidos."}
    except Exception:
        status, body = 503, {"error": "Servicio no disponible."}
    return func.HttpResponse(json.dumps(body), status_code=status, mimetype="application/json",
                             headers={"Cache-Control": "no-store"})
