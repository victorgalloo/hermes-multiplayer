#!/usr/bin/env bash
# Hermes Multiplayer · setup idempotente del plano de control en Supabase.
# Lee el token de administración de ~/.config/supabase-builderday/pat SIN imprimirlo.
# Las llaves salen enmascaradas. La llave de servicio JAMÁS va al repo.
set -euo pipefail
cd "$(dirname "$0")"
exec python3 - "$@" <<'PY'
import json, os, re, secrets, subprocess, sys, urllib.request, urllib.error

CONF = os.path.expanduser("~/.config/supabase-builderday")
PAT = open(os.path.join(CONF, "pat")).read().strip()
REF = open(os.path.join(CONF, "ref")).read().strip()
API = "https://api.supabase.com/v1"
BASE = f"https://{REF}.supabase.co"
DOMINIO = "demo.constanza.app"
E, V, O, C, U = (f"00000000-0000-4000-a000-00000000000{i}" for i in range(1, 6))
DEMOS = [  # (correo, org, rol, nombre, etiqueta del botón; None = sin botón)
    (f"admin@{DOMINIO}", E, "admin_empresa", "Admin demo", "Admin de la empresa"),
    (f"ventas@{DOMINIO}", V, "miembro", "Ventas demo", "Ventas (interno)"),
    (f"colegio@{DOMINIO}", C, "admin_org", "Colegio demo", "Colegio (cliente)"),
    (f"universidad@{DOMINIO}", U, "miembro", "Universidad demo", "Universidad (cliente)"),
    (f"lector@{DOMINIO}", U, "lector", "Lector demo", None),
]

def mask(s):
    return (s[:6] + "…" + f"({len(s)} car.)") if s else "(vacía)"

def http(method, url, headers=None, body=None):
    data = json.dumps(body).encode() if body is not None else None
    h = {"User-Agent": "constanza-multiplayer-setup/1.0", "Accept": "application/json"}
    if data is not None:
        h["Content-Type"] = "application/json"
    h.update(headers or {})
    req = urllib.request.Request(url, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=90) as r:
            raw, code = r.read(), r.status
    except urllib.error.HTTPError as e:
        raw, code = e.read(), e.code
    try:
        js = json.loads(raw) if raw else None
    except Exception:
        js = raw.decode(errors="replace")[:300]
    return code, js

def admin(method, path, body=None):
    return http(method, API + path, {"Authorization": "Bearer " + PAT}, body)

def sql(query, etiqueta):
    code, js = admin("POST", f"/projects/{REF}/database/query", {"query": query})
    if code >= 300:
        sys.exit(f"✗ {etiqueta}: HTTP {code} {str(js)[:600]}")
    print(f"✓ {etiqueta}")
    return js

# 1. Esquema y semilla
sql(open("supabase/schema.sql").read(), "schema.sql aplicado")
sql(open("supabase/seed.sql").read(), "seed.sql aplicado")
sql("notify pgrst, 'reload schema'", "PostgREST recargado")

# 2. Auth: registro abierto y sin correo de confirmación (los invitados entran directo)
code, js = admin("PATCH", f"/projects/{REF}/config/auth", {"mailer_autoconfirm": True, "disable_signup": False})
print(("✓" if code < 300 else "✗") + f" config/auth: HTTP {code}")

# 3. Llaves
code, js = admin("GET", f"/projects/{REF}/api-keys?reveal=true")
if code >= 300 or not isinstance(js, list):
    sys.exit(f"✗ api-keys: HTTP {code}")
def llave(nombre, tipo):
    for k in js:
        if k.get("name") == nombre and k.get("api_key"):
            return k["api_key"]
    for k in js:
        if k.get("type") == tipo and k.get("api_key"):
            return k["api_key"]
    return None
ANON, SERVICE = llave("anon", "publishable"), llave("service_role", "secret")
if not ANON or not SERVICE:
    sys.exit("✗ no encontré llave pública o de servicio")
ruta = os.path.join(CONF, "service_key")
fd = os.open(ruta, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
os.write(fd, SERVICE.encode()); os.close(fd); os.chmod(ruta, 0o600)
print(f"✓ llave pública {mask(ANON)} · llave de servicio {mask(SERVICE)} guardada en {ruta} (600)")

# 4. Usuarios de demo (contraseña pública a propósito; se reutiliza si ya existe config.js)
pw = None
if os.path.exists("config.js"):
    m = re.search(r'demoPass:\s*"([^"]+)"', open("config.js").read())
    pw = m.group(1) if m else None
pw = pw or ("demo-" + secrets.token_urlsafe(9))
SH = {"apikey": SERVICE, "Authorization": "Bearer " + SERVICE}
correos = ",".join("'" + d[0] + "'" for d in DEMOS)
ya = {r["email"]: r["id"] for r in sql(f"select id, email from auth.users where email in ({correos})", "usuarios existentes leídos")}
for correo, org, rol, nombre, _ in DEMOS:
    if correo in ya:
        code, js = http("PUT", f"{BASE}/auth/v1/admin/users/{ya[correo]}", SH, {"password": pw, "email_confirm": True})
        print(("✓" if code < 300 else "✗") + f" usuario {correo}: ya existía, contraseña alineada (HTTP {code})")
    else:
        code, js = http("POST", f"{BASE}/auth/v1/admin/users", SH,
                        {"email": correo, "password": pw, "email_confirm": True, "user_metadata": {"nombre": nombre}})
        print(("✓" if code < 300 else "✗") + f" usuario {correo}: creado (HTTP {code})" + ("" if code < 300 else " " + str(js)[:200]))
valores = ",".join(f"('{c}','{o}','{r}','{n}')" for c, o, r, n, _ in DEMOS)
sql(f"""insert into public.cm_miembros (user_id, org_id, rol, nombre, correo)
select u.id, v.org::uuid, v.rol, v.nombre, u.email from auth.users u
join (values {valores}) v(correo, org, rol, nombre) on u.email = v.correo
on conflict (user_id, org_id) do update set rol = excluded.rol, nombre = excluded.nombre, activo = true""", "membresías de demo")

# config.js (público: URL, llave pública y contraseña de demo)
cfg = {
    "url": BASE, "anonKey": ANON, "demoPass": pw,
    "demos": [{"correo": c, "etiqueta": e} for c, _, _, _, e in DEMOS if e],
    "repo": "https://github.com/victorgalloo/hermes-multiplayer",
}
# Llave del baúl: la privada se queda en este servidor (600); a config.js solo va la pública.
import base64 as _b64, os as _os, subprocess as _sp
_priv = _os.path.expanduser("~/.config/supabase-builderday/baul_privada.pem")
if not _os.path.exists(_priv):
    _sp.run(["openssl", "genpkey", "-algorithm", "RSA", "-pkeyopt", "rsa_keygen_bits:2048", "-out", _priv], check=True, capture_output=True)
    _os.chmod(_priv, 0o600)
baul_pub = _b64.b64encode(_sp.run(["openssl", "pkey", "-in", _priv, "-pubout", "-outform", "DER"], check=True, capture_output=True).stdout).decode()
lineas = ["// Generado por setup.sh. Todo lo de aquí es público a propósito (la llave pública solo pasa por RLS).",
          "window.CM_CONFIG = {",
          f'  url: {json.dumps(cfg["url"])},', f'  anonKey: {json.dumps(cfg["anonKey"])},',
          f'  demoPass: "{pw}",', f'  demos: {json.dumps(cfg["demos"], ensure_ascii=False)},',
          f'  repo: {json.dumps(cfg["repo"])},', f'  baulLlave: "{baul_pub}"', "};", ""]
open("config.js", "w").write("\n".join(lineas))
print("✓ config.js escrito")

# 5. Prueba real de gobierno de datos
def entra(correo):
    code, js = http("POST", f"{BASE}/auth/v1/token?grant_type=password", {"apikey": ANON}, {"email": correo, "password": pw})
    if code >= 300:
        sys.exit(f"✗ no pude entrar como {correo}: HTTP {code} {str(js)[:200]}")
    return js["access_token"]
def notas(correo):
    t = entra(correo)
    code, js = http("GET", f"{BASE}/rest/v1/cm_conocimiento?select=titulo,alcance,org_id",
                    {"apikey": ANON, "Authorization": "Bearer " + t})
    if code >= 300:
        sys.exit(f"✗ REST como {correo}: HTTP {code} {str(js)[:200]}")
    return js
nc, na = notas(f"colegio@{DOMINIO}"), notas(f"admin@{DOMINIO}")
ve_uni = any(n["org_id"] == U for n in nc)
print(f"PRUEBA · colegio@ ve {len(nc)} notas · admin@ ve {len(na)} notas · colegio ve la nota de Universidad: {'SÍ (MAL)' if ve_uni else 'NO (bien)'}")
if len(nc) == len(na) or ve_uni:
    sys.exit("✗ la prueba de gobierno de datos FALLÓ")
code, js = http("POST", f"{BASE}/rest/v1/rpc/cm_resumen_publico", {"apikey": ANON}, {})
print(f"PRUEBA · cm_resumen_publico (sin sesión): HTTP {code} {json.dumps(js)}")

# 6. Publica config.js
subprocess.run(["git", "add", "config.js"], check=True)
if subprocess.run(["git", "diff", "--cached", "--quiet"]).returncode != 0:
    subprocess.run(["git", "commit", "-q", "-m", "Conecta el sitio con Supabase (config.js)"], check=True)
    r = subprocess.run(["git", "push", "-q", "-u", "origin", "HEAD"])
    print("✓ config.js publicado" if r.returncode == 0 else "✗ git push falló")
else:
    print("✓ config.js sin cambios")
PY
