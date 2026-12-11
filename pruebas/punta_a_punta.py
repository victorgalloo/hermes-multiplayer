#!/usr/bin/env python3
"""Prueba de punta a punta por REST contra el proyecto real. Lee solo config.js (público).
Uso: python3 pruebas/punta_a_punta.py   (el trabajador debe estar corriendo)"""
import json, os, re, secrets, sys, time, urllib.request, urllib.error

AQUI = os.path.dirname(os.path.abspath(__file__))
cfg = open(os.path.join(AQUI, "..", "config.js")).read()
URL = re.search(r'url:\s*"([^"]+)"', cfg).group(1)
ANON = re.search(r'anonKey:\s*"([^"]+)"', cfg).group(1)
PW = re.search(r'demoPass:\s*"([^"]+)"', cfg).group(1)
C, U = "00000000-0000-4000-a000-000000000004", "00000000-0000-4000-a000-000000000005"
fallas = []

def http(metodo, ruta, token=None, cuerpo=None, llave=ANON):
    h = {"apikey": llave, "Authorization": "Bearer " + (token or llave), "User-Agent": "constanza-multiplayer-prueba/1.0"}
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

def ok(cond, texto):
    print(("  PASA  " if cond else "  FALLA ") + texto)
    if not cond:
        fallas.append(texto)

def entra(correo, pw=PW):
    code, js = http("POST", "/auth/v1/token?grant_type=password", cuerpo={"email": correo, "password": pw})
    assert code == 200, f"no entró {correo}: {code}"
    return js["access_token"]

def pedir_y_esperar(token, org, pregunta, quien):
    code, tid = http("POST", "/rest/v1/rpc/cm_pedir", token, {"p_org": org, "p_pregunta": pregunta})
    ok(code == 200 and isinstance(tid, str), f"{quien}: cm_pedir aceptada (HTTP {code})")
    if code != 200:
        print("   ", tid); return None, []
    t0 = time.time(); t = {}
    while time.time() - t0 < 150:
        _, f = http("GET", f"/rest/v1/cm_tareas?id=eq.{tid}&select=estado,plan,respuesta,motivo", token)
        t = f[0] if f else {}
        if t.get("estado") in ("lista", "rechazada"):
            break
        time.sleep(2)
    ok(t.get("estado") == "lista", f"{quien}: tarea {t.get('estado')} en {time.time() - t0:.0f} s, {len(t.get('plan') or [])} pasos" + (f" · motivo: {t.get('motivo')}" if t.get("motivo") else ""))
    print("    respuesta:", (t.get("respuesta") or "")[:220].replace("\n", " "))
    _, uso = http("GET", f"/rest/v1/cm_uso?tarea_id=eq.{tid}&select=modelo,papel,tokens_entrada,tokens_salida&order=id", token)
    for u in uso or []:
        print(f"    uso: {u['papel']:<12} {u['modelo']:<36} {u['tokens_entrada']:>5} entrada + {u['tokens_salida']:>4} salida")
    return tid, uso or []

_, mods = http("GET", "/rest/v1/cm_modelos?select=id,tipo", entra("admin@demo.constanza.app"))
TIPO = {m["id"]: m["tipo"] for m in mods}
def tokens(uso, tipo):
    return sum(u["tokens_entrada"] + u["tokens_salida"] for u in uso if TIPO.get(u["modelo"]) == tipo and u["tokens_entrada"] > 0 and u["tokens_salida"] > 0)

print("1. Tarea del Colegio (cliente)")
tc = entra("colegio@demo.constanza.app")
id_c, uso_c = pedir_y_esperar(tc, C, "¿Qué necesito para inscribirme y cuándo abren las inscripciones?", "colegio")
ok(tokens(uso_c, "frontera") > 0, f"colegio: tokens reales de modelo de frontera = {tokens(uso_c, 'frontera')}")
ok(tokens(uso_c, "abierto") > 0, f"colegio: tokens reales de modelo abierto = {tokens(uso_c, 'abierto')}")

print("2. Tarea de la Universidad (otro cliente, otro modelo de talacha)")
tu = entra("universidad@demo.constanza.app")
id_u, uso_u = pedir_y_esperar(tu, U, "¿Qué promedio pide la beca de excelencia y cuándo se solicita?", "universidad")
tal_c = {u["modelo"] for u in uso_c if u["papel"] == "talacha"}; tal_u = {u["modelo"] for u in uso_u if u["papel"] == "talacha"}
ok(tokens(uso_u, "frontera") > 0 and tokens(uso_u, "abierto") > 0, f"universidad: frontera {tokens(uso_u, 'frontera')} · abierto {tokens(uso_u, 'abierto')} tokens")
ok(bool(tal_c) and bool(tal_u) and not (tal_c & tal_u), f"talacha distinta por cliente: colegio {sorted(tal_c)} · universidad {sorted(tal_u)}")

print("3. Aislamiento: colegio@ no lee nada de Universidad")
for tabla in ("cm_conocimiento", "cm_tareas", "cm_uso"):
    code, f = http("GET", f"/rest/v1/{tabla}?org_id=eq.{U}&select=org_id", tc)
    _, propias = http("GET", f"/rest/v1/{tabla}?org_id=eq.{C}&select=org_id", tc)
    ok(code == 200 and f == [], f"{tabla}: colegio ve {len(f) if isinstance(f, list) else f} renglones de Universidad (y {len(propias)} propios)")
code, f = http("GET", f"/rest/v1/cm_tareas?id=eq.{id_u}&select=id", tc)
ok(f == [], "colegio no puede leer la tarea de Universidad ni pidiéndola por id")
code, f = http("POST", "/rest/v1/rpc/cm_pedir", tc, {"p_org": U, "p_pregunta": "hola"})
ok(code >= 400, f"colegio no puede pedir tareas a nombre de Universidad (HTTP {code})")
code, f = http("POST", "/rest/v1/cm_uso", tc, {"org_id": C, "modelo": "x", "papel": "talacha", "tokens_entrada": 1, "tokens_salida": 1})
ok(code >= 400, f"nadie escribe directo en cm_uso (HTTP {code})")
code, f = http("PATCH", f"/rest/v1/cm_tareas?id=eq.{id_c}", tc, {"respuesta": "alterada"})
ok(code >= 400, f"nadie escribe directo en cm_tareas (HTTP {code})")
code, f = http("GET", "/rest/v1/cm_orgs?select=margen_pct", tc)
ok(code >= 400, f"un cliente no lee el margen (HTTP {code})")
code, f = http("GET", "/rest/v1/cm_modelos?select=precio_entrada_usd_1m", tc)
ok(code >= 400, f"un cliente no lee el costo por modelo (HTTP {code})")

print("4. Un lector no puede pedir tareas")
tl = entra("lector@demo.constanza.app")
code, f = http("POST", "/rest/v1/rpc/cm_pedir", tl, {"p_org": U, "p_pregunta": "hola"})
ok(code >= 400, f"lector: cm_pedir rechazada (HTTP {code}: {(f or {}).get('message') if isinstance(f, dict) else f})")
_, f = http("GET", "/rest/v1/cm_conocimiento?select=id", tl)
ok(isinstance(f, list) and len(f) > 0, f"lector: sí puede leer ({len(f)} notas)")

print("5. Sin sesión y sin invitación")
code, f = http("GET", "/rest/v1/cm_conocimiento?select=id")
ok(code >= 400 or f == [], f"sin sesión no se lee conocimiento (HTTP {code})")
code, f = http("POST", "/rest/v1/rpc/cm_resumen_publico", cuerpo={})
ok(code == 200 and all(isinstance(v, int) for v in f.values()), f"resumen público solo trae conteos: {json.dumps(f)}")
correo, pw = f"sin-invitacion-{secrets.token_hex(4)}@demo.constanza.app", secrets.token_urlsafe(12)
code, js = http("POST", "/auth/v1/signup", cuerpo={"email": correo, "password": pw})
if code == 200 and js.get("access_token"):
    tn = js["access_token"]; cuenta = {}
    for tabla in ("cm_conocimiento", "cm_orgs", "cm_tareas", "cm_miembros"):
        _, f = http("GET", f"/rest/v1/{tabla}?select=*" if tabla not in ("cm_orgs",) else f"/rest/v1/{tabla}?select=id", tn)
        cuenta[tabla] = len(f) if isinstance(f, list) else f
    ok(all(v == 0 for v in cuenta.values()), f"registrado sin invitación no ve nada: {cuenta}")
    code, f = http("POST", "/rest/v1/rpc/cm_pedir", tn, {"p_org": C, "p_pregunta": "hola"})
    ok(code >= 400, f"registrado sin invitación no puede pedir (HTTP {code})")
    ruta = os.path.expanduser("~/.config/supabase-builderday/service_key")
    if os.path.exists(ruta):
        sk = open(ruta).read().strip()
        code, _ = http("DELETE", f"/auth/v1/admin/users/{js['user']['id']}", llave=sk)
        print(f"    usuario de prueba borrado (HTTP {code})")
else:
    ok(False, f"no pude registrar al usuario sin invitación (HTTP {code})")

print(f"\nRESULTADO: {'TODO PASA' if not fallas else str(len(fallas)) + ' FALLAS'}")
sys.exit(1 if fallas else 0)
