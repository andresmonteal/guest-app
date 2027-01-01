import hashlib
import threading
import time
import re
import secrets
import phonenumbers as phones
from datetime import date as calendar_date, datetime, timedelta, timezone

BOGOTA = timezone(timedelta(hours=-5))
FIELDS = "names firstSurname birthDate type number email phone phoneCountry residenceCountry residence originCountry origin".split()
PURPOSES = ["Turismo y vacaciones", "Trabajo o negocios", "Visita a familiares o amigos",
            "Estudios", "Salud", "Eventos o congresos", "Tránsito", "Otro"]
COUNTRIES = {region: phones.country_code_for_region(region) for region in phones.SUPPORTED_REGIONS}
CHECK_IN, CHECK_OUT = "15:00", "11:00"


class Problem(Exception):
    def __init__(self, status, message):
        self.status, self.message = status, message


def check(ok, message="Revisa los campos obligatorios.", status=400):
    if not ok:
        raise Problem(status, message)


def field(obj, key, optional=False):
    value = obj.get(key, "" if optional else None)
    check(isinstance(value, str) and len(value) <= 120 and value.isprintable())
    check(optional or value.strip())
    return value.strip()


def date(value):
    check(re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d", value))
    return datetime.fromisoformat(value).replace(tzinfo=BOGOTA)


def person(row, arrival):
    check(isinstance(row, dict))
    p = {k: field(row, k) for k in FIELDS}
    p["secondSurname"] = field(row, "secondSurname", True)
    for key in ("residenceCountry", "originCountry", "phoneCountry"):
        check(p[key] in COUNTRIES, "Selecciona un país de la lista.")
    check(re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", p["birthDate"]), "Revisa la fecha de nacimiento.")
    birth = calendar_date.fromisoformat(p["birthDate"])
    check(birth <= min(arrival, datetime.now(BOGOTA).date()), "Revisa la fecha de nacimiento.")
    age = arrival.year - birth.year - ((arrival.month, arrival.day) < (birth.month, birth.day))
    p["minor"] = age < 18
    check(p["type"] in ["CC", "CE", "Pasaporte", "TI", "RC", "PPT", "Otro"])
    check(re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", p["email"]), "Correo inválido.")
    message = "Revisa el país y el número de teléfono."
    check(re.fullmatch(r"[+]?[0-9 ().-]+", p["phone"]), message)
    try:
        number = phones.parse(p["phone"], p["phoneCountry"])
    except phones.NumberParseException:
        raise Problem(400, message)
    check(number.country_code == COUNTRIES[p["phoneCountry"]] and phones.is_possible_number(number), message)
    p["phone"] = phones.format_number(number, phones.PhoneNumberFormat.E164)
    return p


def identity(p):
    return p["type"], "".join(p["number"].upper().split())


def digest(code):
    return hashlib.sha256(code.encode()).hexdigest()


ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
DENIED = "Código incorrecto o inactivo. Pide un nuevo código a tu anfitrión."


def code_hash(value):
    if not isinstance(value, str) or len(value) > 120:
        return None
    value = value.strip()
    # Preserve previously issued, case-sensitive codes.
    if re.fullmatch(r"[a-zA-Z0-9_-]{24}", value):
        return digest(value)
    compact = value.replace("-", "").replace(" ", "").upper()
    if len(compact) == 16 and all(c in ALPHABET for c in compact):
        return digest(compact)
    return None


def issue(store, booking):
    for _ in range(4):
        code = "-".join("".join(secrets.choice(ALPHABET) for _ in range(4)) for _ in range(4))
        key = code_hash(code)
        if not store.by_hash(key):
            booking.update(hash=key, active=True)
            return code
    raise Problem(503, "No se pudo generar el código. Intenta de nuevo.")


class GuestLimit:
    """Bound guest lookups per worker, including requests with changing source headers."""
    def __init__(self):
        self.lock = threading.Lock()
        self.requests = []

    def allow(self, source):
        with self.lock:
            now = time.monotonic()
            self.requests = [(t, s) for t, s in self.requests if now - t < 60]
            key = digest(source)
            if len(self.requests) >= 60 or sum(s == key for _, s in self.requests) >= 12:
                return False
            self.requests.append((now, key))
            return True


guest_limit = GuestLimit()


def close_access(b):
    b.update(active=False, hash="")
    b.pop("correction", None)
    b.pop("groupEdit", None)


def editable(p):
    return {k: p[k] for k in FIELDS + ["secondSurname", "surnames"] if k in p}


def group_save(b, d, rows):
    previous = b["guests"]
    check(len(rows) >= len(previous), "No puedes eliminar huéspedes.")
    purpose, plate = field(d, "purpose"), field(d, "plate", True)
    check(purpose in PURPOSES or purpose == b["purpose"], "Selecciona el motivo del viaje.")
    updated = []
    seen = set()
    for i, row in enumerate(rows):
        old = previous[i] if i < len(previous) else None
        if old and row == editable(old):
            p = old
        else:
            p = person(row, date(b["start"]).date())
            if old and editable(p) == editable(old):
                p = old
            else:
                p.update(approved=False, particular=bool(old and old["particular"] and identity(old) == identity(p)),
                         revision=old.get("revision", 0) + 1 if old else 0)
        check(identity(p) not in seen, "Hay documentos repetidos. Revisa el grupo.")
        seen.add(identity(p))
        updated.append(p)
    b.update(guests=updated, expected=max(b["expected"], len(updated)), purpose=purpose, plate=plate)
    close_access(b)


def public(b):
    if "groupEdit" in b:
        if datetime.fromisoformat(b["groupEdit"]["until"]) <= datetime.now(BOGOTA):
            close_access(b)
    elif len(b["guests"]) >= b["expected"] and "correction" not in b:
        close_access(b)
    return {k: v for k, v in b.items() if not k.startswith("_") and k != "hash"}


def handle(store, data, host, source="unknown", *, viewer=False):
    try:
        check(isinstance(data, dict))
        if data.get("action") in ("open", "submit"):
            check(guest_limit.allow(source), "Demasiados intentos. Espera un minuto.", 429)
        return 200, execute(store, data, host, viewer=viewer)
    except Problem as e:
        return e.status, dict(error=e.message)
    except (ValueError, TypeError):
        return 400, dict(error="Datos inválidos.")
    except Exception:
        return 503, dict(error="Servicio no disponible.")


def execute(store, d, host, *, viewer=False):
    action = d.get("action")
    guest = action in ("open", "submit")
    check(guest or host or (viewer and action == "list"), "Acceso restringido.", 403)
    now = datetime.now(BOGOTA)
    if action == "list":
        return sorted(map(public, store.all()), key=lambda b: b["start"])
    if action == "create":
        b = {k: field(d, k) for k in ("unit", "reference", "start", "end")}
        if len(b["start"]) == len(b["end"]) == 10:
            check(b["start"] < b["end"], "La salida debe ser posterior a la entrada.")
            b["start"] += "T" + CHECK_IN
            b["end"] += "T" + CHECK_OUT
        check(date(b["start"]) < date(b["end"]) and now < date(b["end"]), "Revisa las fechas.")
        n = d.get("expected")
        check(type(n) is int and 1 <= n <= 50)
        b.update(id=secrets.token_hex(16), expected=n, guests=[], purpose="", plate="")
    else:
        if guest:
            key = code_hash(d.get("code"))
            check(key, DENIED, 403)
            matches = store.by_hash(key)
            check(len(matches) == 1, DENIED, 403)
            b = matches[0]
            check(("id" not in d or d["id"] == b["id"]) and b.get("active") and
                  date(b["end"]) > now and secrets.compare_digest(b["hash"], key), DENIED, 403)
            target = b.get("correction")
            correcting = target is not None
            group = b.get("groupEdit")
            if group:
                check(datetime.fromisoformat(group["until"]) > now, DENIED, 403)
            check(group or correcting or len(b["guests"]) < b["expected"], DENIED, 403)
            limit = group["limit"] if group else (1 if correcting else b["expected"])
            if action == "open":
                form = dict(expected=limit, correction=correcting, arrival=b["start"][:10],
                            today=now.date().isoformat(), countries=COUNTRIES, purposes=PURPOSES)
                if group:
                    form["edit"] = dict(guests=[editable(p) for p in b["guests"]],
                                        purpose=b["purpose"], plate=b["plate"], until=group["until"])
                return form
            rows = d.get("guests")
            check(isinstance(rows, list) and 1 <= len(rows) <= limit)
            if group:
                check(d.get("groupEdit") is True, "Abre el formulario de corrección nuevamente.")
                group_save(b, d, rows)
                store.save(b)
                return dict(ok=True)
            guests = list(b["guests"])
            seen = {identity(p) for i, p in enumerate(guests) if i != target}
            for row in rows:
                p = person(row, date(b["start"]).date())
                if correcting:
                    check(identity(p) not in seen, "Verifica los datos con tu anfitrión.", 409)
                    old = guests[target]
                    guests[target] = dict(p, approved=False,
                                          particular=old["particular"] and identity(old) == identity(p),
                                          revision=old.get("revision", 0) + 1)
                elif identity(p) not in seen:
                    seen.add(identity(p))
                    guests.append(dict(p, approved=False, particular=False))
            check(len(guests) <= b["expected"], "Verifica el grupo con tu anfitrión.", 409)
            if not correcting:
                purpose, plate = field(d, "purpose"), field(d, "plate", True)
                check(purpose in PURPOSES, "Selecciona el motivo del viaje.")
                if len(guests) == len(b["guests"]):
                    return dict(ok=True)
                if not b["purpose"]:
                    b.update(purpose=purpose, plate=plate)
            b["guests"] = guests
            if correcting or len(guests) == b["expected"]:
                close_access(b)
            store.save(b)
            return dict(ok=True)
        ident = field(d, "id")
        check(re.fullmatch("[a-f0-9]{32}", ident))
        b = store.get(ident)
        check(b, "Reserva inexistente.", 404)
        if action == "delete":
            store.delete(b)
            return {}
        if action == "status":
            i, key = d.get("index"), d.get("key")
            check(type(i) is int and 0 <= i < len(b["guests"]))
            check(key in ("approved", "particular") and type(d.get("value")) is bool)
            check(b["guests"][i].get("revision", 0) == d.get("revision", 0),
                  "Los datos cambiaron. Actualiza la reserva.", 409)
            b["guests"][i][key] = d["value"]
        else:
            check(action in ("renew", "revoke", "extend", "correct", "group"))
    result = {}
    if action in ("create", "renew", "extend", "correct", "group"):
        check(date(b["end"]) > now, "Reserva finalizada.")
        if action == "extend":
            n = d.get("expected")
            check(type(n) is int and b["expected"] < n <= 50, "Revisa el total de huéspedes.")
            b["expected"] = n
        b.pop("groupEdit", None)
        if action == "group":
            limit = d.get("limit")
            check(b["guests"] and type(limit) is int and b["expected"] <= limit <= 50,
                  "Revisa el máximo de huéspedes.")
            check(d.get("confirmDisclosure") is True, "Confirma el acceso del titular.")
            until = min(now + timedelta(minutes=30), date(b["end"]))
            b.pop("correction", None)
            b["groupEdit"] = dict(limit=limit, until=until.isoformat(timespec="seconds"))
        elif action == "correct":
            i = d.get("index")
            check(type(i) is int and 0 <= i < len(b["guests"]))
            b["correction"] = i
        else:
            check(len(b["guests"]) < b["expected"], "El registro ya está completo.", 409)
            b.pop("correction", None)
        result["code"] = issue(store, b)
    elif action == "revoke":
        close_access(b)
    store.save(b)
    return dict(result, booking=public(b))
