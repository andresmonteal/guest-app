import base64
import json
import os
import sys
from pathlib import Path

import azure.functions as func

packages = str(Path(__file__).parent / ".python_packages/lib/site-packages")
if packages not in sys.path:
    sys.path.insert(0, packages)
from core import handle


def storage():
    if not os.getenv("FIRESTORE_SERVICE_ACCOUNT_JSON"):
        raise RuntimeError("CONFIG")
    try:
        from firestore_store import storage as get_store
    except ImportError:
        raise RuntimeError("IMPORT") from None
    except Exception:
        raise RuntimeError("SDK") from None
    try:
        return get_store()
    except Exception:
        raise RuntimeError("INIT") from None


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
        source = req.headers.get("x-forwarded-for", "unknown").split(",")[-1].strip()
        status, body = handle(storage(), data, host, source)
    except RuntimeError as exc:
        code = str(exc) if str(exc) in {"CONFIG", "SDK", "INIT", "IMPORT"} else "API"
        status, body = 503, {"error": "Servicio no disponible.", "code": code}
    except ValueError:
        status, body = 400, {"error": "Datos inválidos."}
    except Exception:
        status, body = 503, {"error": "Servicio no disponible."}
    return func.HttpResponse(json.dumps(body), status_code=status, mimetype="application/json",
                             headers={"Cache-Control": "no-store"})
