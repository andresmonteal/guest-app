import hashlib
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


def public(b):
    return {k: v for k, v in b.items() if not k.startswith("_") and k != "hash"}


def handle(store, data, host):
    try:
        check(isinstance(data, dict))
        return 200, execute(store, data, host)
    except Problem as e:
        return e.status, dict(error=e.message)
    except (ValueError, TypeError):
        return 400, dict(error="Datos inválidos.")
    except Exception:
        return 503, dict(error="Servicio no disponible.")


def execute(store, d, host):
    action = d.get("action")
    guest = action in ("open", "submit")
    check(guest or host, "Acceso restringido.", 403)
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
        ident = field(d, "id")
        check(re.fullmatch("[a-f0-9]{32}", ident))
        b = store.get(ident)
        if guest:
            check(b and b["hash"] and date(b["end"]) > now and
                  secrets.compare_digest(b["hash"], digest(field(d, "code", True))),
                  "Código incorrecto o enlace inactivo.", 403)
            if action == "open":
                return dict(expected=b["expected"], arrival=b["start"][:10],
                            today=now.date().isoformat(), countries=COUNTRIES, purposes=PURPOSES)
            rows = d.get("guests")
            check(isinstance(rows, list) and 1 <= len(rows) <= b["expected"])
            purpose, plate = field(d, "purpose"), field(d, "plate", True)
            check(purpose in PURPOSES, "Selecciona el motivo del viaje.")
            seen = {identity(p) for p in b["guests"]}
            for row in rows:
                p = person(row, date(b["start"]).date())
                if identity(p) not in seen:
                    seen.add(identity(p))
                    b["guests"].append(dict(p, approved=False, particular=False))
            check(len(seen) <= b["expected"], "Verifica el grupo con tu anfitrión.", 409)
            if not b["purpose"]:
                b.update(purpose=purpose, plate=plate)
            store.save(b)
            return dict(ok=True)
        check(b, "Reserva inexistente.", 404)
        if action == "delete":
            store.delete(b)
            return {}
        if action == "status":
            i, key = d.get("index"), d.get("key")
            check(type(i) is int and 0 <= i < len(b["guests"]))
            check(key in ("approved", "particular") and type(d.get("value")) is bool)
            b["guests"][i][key] = d["value"]
        else:
            check(action in ("renew", "revoke"))
    result = {}
    if action in ("create", "renew"):
        check(date(b["end"]) > now, "Reserva finalizada.")
        result["code"] = secrets.token_urlsafe(18)
        b.update(hash=digest(result["code"]), active=True)
    elif action == "revoke":
        b.update(hash="", active=False)
    store.save(b)
    return dict(result, booking=public(b))
