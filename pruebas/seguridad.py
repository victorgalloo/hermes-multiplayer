#!/usr/bin/env python3
"""Prueba de seguridad: ataca el proyecto real como lo haría alguien sin sesión y como un cliente (Colegio)
que quiere ver o tocar lo de otro cliente (Universidad). Cada ataque debe salir BLOQUEADO.
Solo usa lo que es público (config.js y los usuarios de demo). Uso: python3 pruebas/seguridad.py"""
import json, os, re, sys, urllib.request, urllib.error

AQUI = os.path.dirname(os.path.abspath(__file__))
cfg = open(os.path.join(AQUI, "..", "config.js")).read()
URL = re.search(r'url:\s*"([^"]+)"', cfg).group(1)
ANON = re.search(r'anonKey:\s*"([^"]+)"', cfg).group(1)
PW = re.search(r'demoPass:\s*"([^"]+)"', cfg).group(1)
C, U = "00000000-0000-4000-a000-000000000004", "00000000-0000-4000-a000-000000000005"   # Colegio y Universidad (semilla)
NADA = "00000000-0000-0000-0000-000000000000"

def http(metodo, ruta, token=None, cuerpo=None):
    h = {"apikey": ANON, "Authorization": "Bearer " + (token or ANON), "User-Agent": "hermes-multiplayer-seguridad/1.0",
         "Prefer": "return=representation"}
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

code, ses = http("POST", "/auth/v1/token?grant_type=password", cuerpo={"email": "colegio@demo.constanza.app", "password": PW})
if code != 200:
    sys.exit(f"No pude entrar como Colegio ({code})")
T, YO = ses["access_token"], ses["user"]["id"]

ATAQUES = [
    # (quién, qué intenta, método, ruta, cuerpo)
    ("Sin sesión", "Leer el conocimiento", "GET", "/rest/v1/cm_conocimiento?select=titulo", None),
    ("Sin sesión", "Leer las tareas", "GET", "/rest/v1/cm_tareas?select=pregunta", None),
    ("Sin sesión", "Leer los tableros", "POST", "/rest/v1/rpc/cm_tableros", {}),
    ("Colegio", "Leer las notas privadas de la Universidad", "GET", f"/rest/v1/cm_conocimiento?select=titulo&org_id=eq.{U}", None),
    ("Colegio", "Leer las tareas de la Universidad", "GET", f"/rest/v1/cm_tareas?select=pregunta&org_id=eq.{U}", None),
    ("Colegio", "Leer el consumo de la Universidad", "GET", f"/rest/v1/cm_uso?select=modelo&org_id=eq.{U}", None),
    ("Colegio", "Leer la bitácora de la Universidad", "GET", f"/rest/v1/cm_bitacora?select=accion&org_id=eq.{U}", None),
    ("Colegio", "Ver el costo de los modelos", "GET", "/rest/v1/cm_modelos?select=id,precio_entrada_usd_1m", None),
    ("Colegio", "Ver el margen que se le cobra", "GET", "/rest/v1/cm_orgs?select=nombre,margen_pct", None),
    ("Colegio", "Ver los precios por la función del admin", "POST", "/rest/v1/rpc/cm_admin_precios", {}),
    ("Colegio", "Cargarle consumo falso a la Universidad", "POST", "/rest/v1/cm_uso", {"org_id": U, "modelo": "falso", "papel": "talacha", "tokens_entrada": 0, "tokens_salida": 0}),
    ("Colegio", "Renombrar a la Universidad", "PATCH", f"/rest/v1/cm_orgs?id=eq.{U}", {"nombre": "Universidad Ejemplo Sur"}),
    ("Colegio", "Borrar una nota", "DELETE", f"/rest/v1/cm_conocimiento?id=eq.{NADA}", None),
    ("Colegio", "Pedir una tarea a nombre de la Universidad", "POST", "/rest/v1/rpc/cm_pedir", {"p_org": U, "p_pregunta": "prueba de seguridad"}),
    ("Colegio", "Subirse a admin de toda la empresa", "POST", "/rest/v1/rpc/cm_cambiar_rol", {"p_user": YO, "p_org": C, "p_rol": "admin_empresa"}),
    ("Colegio", "Publicar una nota para toda la empresa", "POST", "/rest/v1/rpc/cm_guardar_nota", {"p_org": C, "p_alcance": "empresa", "p_titulo": "prueba", "p_contenido": "prueba"}),
    ("Colegio", "Escribir en la bitácora a mano", "POST", "/rest/v1/rpc/cm_log", {"p_org": C, "p_accion": "falso", "p_detalle": {}}),
]

pasaron, filas = 0, []
for quien, que, metodo, ruta, cuerpo in ATAQUES:
    code, r = http(metodo, ruta, T if quien == "Colegio" else None, cuerpo)
    vacio = r in (None, [], "") or r == {}
    bloqueado = code >= 400 or (code in (200, 204) and vacio)
    if code >= 400:
        motivo = (r.get("message") if isinstance(r, dict) else str(r))[:70]
    else:
        motivo = "0 filas" if vacio else f"respondió con datos: {str(r)[:60]}"
    filas.append((quien, que, "BLOQUEADO" if bloqueado else "PASÓ", code, motivo))
    pasaron += not bloqueado

for quien, que, res, code, motivo in filas:
    print(f"{res:9} | {quien:10} | {que:45} | HTTP {code} | {motivo}")
print(f"\n{len(filas) - pasaron} de {len(filas)} ataques bloqueados.")
if "--md" in sys.argv:
    print("\n| Quién | Qué intenta | Resultado | Qué contestó la base |\n| --- | --- | --- | --- |")
    for quien, que, res, code, motivo in filas:
        print(f"| {quien} | {que} | {'Bloqueado' if res == 'BLOQUEADO' else '**Pasó**'} | {motivo} (HTTP {code}) |")
sys.exit(1 if pasaron else 0)
