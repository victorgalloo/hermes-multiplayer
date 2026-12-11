#!/usr/bin/env python3
"""Prueba del baúl de contraseñas contra el proyecto real. Guarda una contraseña inventada como admin del Colegio,
intenta sacarla por todos los caminos que tiene un usuario (cada uno debe salir BLOQUEADO) y la borra al final.
Si corre en el servidor del agente (donde viven la llave de servicio y la llave privada), además comprueba que el
agente sí la abre y que el uso quedó en la bitácora.   Uso: python3 pruebas/baul.py [--md]"""
import base64, hashlib, json, os, re, secrets, subprocess, sys, tempfile, urllib.request, urllib.error

AQUI = os.path.dirname(os.path.abspath(__file__))
cfg = open(os.path.join(AQUI, "..", "config.js")).read()
URL = re.search(r'url:\s*"([^"]+)"', cfg).group(1)
ANON = re.search(r'anonKey:\s*"([^"]+)"', cfg).group(1)
PW = re.search(r'demoPass:\s*"([^"]+)"', cfg).group(1)
PUB = re.search(r'baulLlave:\s*"([^"]+)"', cfg).group(1)
C = "00000000-0000-4000-a000-000000000004"   # Colegio (semilla)
CONF = os.path.expanduser("~/.config/supabase-builderday")
SOY_AGENTE = os.path.exists(os.path.join(CONF, "service_key")) and os.path.exists(os.path.join(CONF, "baul_privada.pem"))


def http(metodo, ruta, token=None, cuerpo=None, extra=None):
    h = {"apikey": ANON, "Authorization": "Bearer " + (token or ANON), "User-Agent": "hermes-multiplayer-baul/1.0", "Prefer": "return=representation"}
    h.update(extra or {})
    datos = None
    if cuerpo is not None:
        datos = json.dumps(cuerpo).encode(); h["Content-Type"] = "application/json"
    req = urllib.request.Request(URL + ruta, data=datos, method=metodo, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            crudo, code = r.read(), r.status
    except urllib.error.HTTPError as e:
        crudo, code = e.read(), e.code
    try:
        return code, (json.loads(crudo) if crudo else None)
    except ValueError:
        return code, crudo.decode(errors="replace")[:200]


def entra(correo):
    code, s = http("POST", "/auth/v1/token?grant_type=password", cuerpo={"email": correo, "password": PW})
    if code != 200:
        sys.exit(f"No pude entrar como {correo} ({code})")
    return s["access_token"]


def cifrar(texto):
    """Lo mismo que hace el navegador: RSA-OAEP con SHA-256 y la llave pública del agente."""
    with tempfile.NamedTemporaryFile(suffix=".der") as f:
        f.write(base64.b64decode(PUB)); f.flush()
        p = subprocess.run(["openssl", "pkeyutl", "-encrypt", "-pubin", "-keyform", "DER", "-inkey", f.name, "-pkeyopt", "rsa_padding_mode:oaep",
                            "-pkeyopt", "rsa_oaep_md:sha256", "-pkeyopt", "rsa_mgf1_md:sha256"], input=texto.encode(), capture_output=True, check=True)
    return base64.b64encode(p.stdout).decode()


colegio, uni, admin, ventas = (entra(x + "@demo.constanza.app") for x in ("colegio", "universidad", "admin", "ventas"))
clave = "inventada-" + secrets.token_hex(6)          # contraseña de prueba, no es de nada real
code, sid = http("POST", "/rest/v1/rpc/cm_baul_guardar", colegio, {"p_org": C, "p_servicio": "Prueba automática", "p_usuario": "prueba@ejemplo.mx", "p_sobre": cifrar(clave)})
if code != 200:
    sys.exit(f"No pude guardar en el baúl: HTTP {code} {sid}")

USAR = {"p_id": sid, "p_motivo": "intento de un usuario"}
ATAQUES = [
    ("Sin sesión", "Leer el baúl", "GET", "/rest/v1/cm_baul?select=servicio", None, None, None),
    ("Sin sesión", "Abrir la contraseña", "POST", "/rest/v1/rpc/cm_baul_usar", None, USAR, None),
    ("Colegio (dueño)", "Leer la columna del secreto", "GET", f"/rest/v1/cm_baul?select=secreto_id&id=eq.{sid}", colegio, None, None),
    ("Colegio (dueño)", "Abrir su propia contraseña", "POST", "/rest/v1/rpc/cm_baul_usar", colegio, USAR, None),
    ("Colegio (dueño)", "Leer el almacén cifrado por la API", "GET", "/rest/v1/decrypted_secrets?select=decrypted_secret", colegio, None, {"Accept-Profile": "vault"}),
    ("Colegio (dueño)", "Guardar una contraseña sin cifrar", "POST", "/rest/v1/rpc/cm_baul_guardar", colegio, {"p_org": C, "p_servicio": "x", "p_usuario": "", "p_sobre": "hola123"}, None),
    ("Admin de la empresa", "Abrir la contraseña del cliente", "POST", "/rest/v1/rpc/cm_baul_usar", admin, USAR, None),
    ("Universidad", "Ver qué guardó el Colegio", "GET", f"/rest/v1/cm_baul?select=servicio&org_id=eq.{C}", uni, None, None),
    ("Universidad", "Borrar la contraseña del Colegio", "POST", "/rest/v1/rpc/cm_baul_borrar", uni, {"p_id": sid}, None),
    ("Ventas (miembro)", "Guardar en el baúl del Colegio", "POST", "/rest/v1/rpc/cm_baul_guardar", ventas, {"p_org": C, "p_servicio": "x", "p_usuario": "", "p_sobre": cifrar("x")}, None),
]
filas, pasaron = [], 0
for quien, que, metodo, ruta, tok, cuerpo, extra in ATAQUES:
    code, r = http(metodo, ruta, tok, cuerpo, extra)
    vacio = r in (None, [], "", {})
    bloqueado = code >= 400 or vacio
    motivo = ((r.get("message") if isinstance(r, dict) else str(r)) or "")[:70] if code >= 400 else ("0 filas" if vacio else "respondió con datos")
    filas.append((quien, que, "BLOQUEADO" if bloqueado else "PASÓ", f"{motivo} (HTTP {code})"))
    pasaron += not bloqueado

code, meta = http("GET", f"/rest/v1/cm_baul?select=servicio,usuario,usos&id=eq.{sid}", colegio)
ve_meta = code == 200 and meta and meta[0]["servicio"] == "Prueba automática"
filas.append(("Colegio (dueño)", "Ver que existe (servicio, usuario, usos)", "SÍ PUEDE" if ve_meta else "FALLÓ", "solo metadatos, sin la contraseña"))
fallos = pasaron + (not ve_meta)

if SOY_AGENTE:
    sys.path.insert(0, os.path.join(AQUI, "..", "worker"))
    import baul
    abierta = baul.abrir(sid, "prueba automática del baúl")
    ok = hashlib.sha256(abierta.encode()).digest() == hashlib.sha256(clave.encode()).digest()
    filas.append(("Agente", "Abrir la contraseña con su llave", "SÍ PUEDE" if ok else "FALLÓ", "coincide con la que se guardó" if ok else "no coincide"))
    code, m2 = http("GET", f"/rest/v1/cm_baul?select=usos&id=eq.{sid}", colegio)
    code, b = http("GET", f"/rest/v1/cm_bitacora?select=actor,accion,detalle&accion=eq.secreto_usado&org_id=eq.{C}&order=id.desc&limit=1", colegio)
    ok2 = bool(m2 and m2[0]["usos"] == 1 and b and b[0]["actor"] == "agente")
    filas.append(("Colegio (dueño)", "Ver en la bitácora que el agente la usó", "SÍ PUEDE" if ok2 else "FALLÓ", (b[0]["detalle"].get("motivo", "") if b else "sin registro")))
    fallos += (not ok) + (not ok2)

code, _ = http("POST", "/rest/v1/rpc/cm_baul_borrar", colegio, {"p_id": sid})
code2, queda = http("GET", f"/rest/v1/cm_baul?select=id&id=eq.{sid}", colegio)
limpio = code < 300 and queda == []
filas.append(("Colegio (dueño)", "Borrarla del baúl", "SÍ PUEDE" if limpio else "FALLÓ", "ya no existe" if limpio else f"HTTP {code}"))
fallos += not limpio

for quien, que, res, motivo in filas:
    print(f"{res:9} | {quien:20} | {que:42} | {motivo}")
print(f"\n{len(ATAQUES) - pasaron} de {len(ATAQUES)} intentos de sacar la contraseña bloqueados." + ("" if SOY_AGENTE else " (Sin llaves del agente aquí: no se probó que el agente la abre.)"))
if "--md" in sys.argv:
    print("\n| Quién | Qué intenta | Resultado | Qué pasó |\n| --- | --- | --- | --- |")
    for quien, que, res, motivo in filas:
        print(f"| {quien} | {que} | {res.capitalize()} | {motivo} |")
sys.exit(1 if fallos else 0)
