#!/usr/bin/env python3
"""Prueba de las funciones de administración por REST (invitar, roles, desactivar, precios, config, alta de cliente).
Deja la base como estaba: borra al usuario y al cliente de prueba y regresa los precios a NULL.
Uso: python3 pruebas/administracion.py   (necesita ~/.config/supabase-builderday/service_key para limpiar)"""
import json, os, re, secrets, sys, urllib.request, urllib.error

AQUI = os.path.dirname(os.path.abspath(__file__))
cfg = open(os.path.join(AQUI, "..", "config.js")).read()
URL, ANON, PW = (re.search(k + r':\s*"([^"]+)"', cfg).group(1) for k in ("url", "anonKey", "demoPass"))
SK = open(os.path.expanduser("~/.config/supabase-builderday/service_key")).read().strip()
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

def rpc(token, fn, **args):
    return http("POST", "/rest/v1/rpc/" + fn, token, args)

ta, tc = entra("admin@demo.constanza.app"), entra("colegio@demo.constanza.app")

# Las cuentas de demo pública no cambian usuarios ni presupuestos (candado cm_es_demo). Para probar esas funciones
# se crean dos admins propios, fuera del dominio de demo, y se borran al final.
E = http("GET", f"/rest/v1/cm_orgs?id=eq.{C}&select=padre_id", llave=SK)[1][0]["padre_id"]
propios = []
def admin_propio(org, rol):
    correo, pw = f"prueba-{rol}-{secrets.token_hex(4)}@pruebas.hermes.test", secrets.token_urlsafe(12)
    code, js = http("POST", "/auth/v1/admin/users", cuerpo={"email": correo, "password": pw, "email_confirm": True}, llave=SK)
    assert code < 300, f"no se creó {correo}: {code} {js}"
    propios.append(js["id"])
    code, r = http("POST", "/rest/v1/cm_miembros", cuerpo={"user_id": js["id"], "org_id": org, "rol": rol, "nombre": "Prueba", "correo": correo}, llave=SK)
    assert code < 300, f"no se dio membresía a {correo}: {code} {r}"
    return entra(correo, pw)
tae, tco = admin_propio(E, "admin_empresa"), admin_propio(C, "admin_org")

print("1. Lo que un admin de cliente NO puede")
ok(rpc(tc, "cm_crear_cliente", p_nombre="No debería")[0] >= 400, "admin de cliente no da de alta clientes")
ok(rpc(tc, "cm_precio_modelo", p_id="deepseek.v3.2", p_entrada=1, p_salida=1)[0] >= 400, "admin de cliente no captura precios")
ok(rpc(tc, "cm_config_org", p_org=C, p_orquestador="global.anthropic.claude-fable-5-2", p_talacha="deepseek.v3.2", p_presupuesto=999999999, p_margen=0)[0] >= 400, "admin de cliente no se sube su propio presupuesto")
ok(rpc(tc, "cm_invitar", p_correo="x@ejemplo.test", p_org=U, p_rol="miembro")[0] >= 400, "admin de cliente no invita gente a otro cliente")
ok(rpc(tc, "cm_invitar", p_correo="x@ejemplo.test", p_org=C, p_rol="admin_empresa")[0] >= 400, "admin de cliente no reparte admin de la empresa")
ok(rpc(tc, "cm_guardar_nota", p_org=C, p_alcance="empresa", p_titulo="x", p_contenido="x")[0] >= 400, "admin de cliente no publica para toda la empresa")
code, f = rpc(tc, "cm_admin_precios")
ok(code == 200 and f == [], f"admin de cliente no ve precios de costo ({len(f) if isinstance(f, list) else f} renglones)")

print("2. Invitación → registro → rol → desactivar (un admin propio del Colegio sobre su gente)")
correo, pw = f"invitado-{secrets.token_hex(4)}@demo.constanza.app", secrets.token_urlsafe(12)
code, r = rpc(tco, "cm_invitar", p_correo=correo, p_org=C, p_rol="lector")
ok(code == 200 and r == "invitado", f"cm_invitar: {r} (HTTP {code})")
code, js = http("POST", "/auth/v1/signup", cuerpo={"email": correo, "password": pw})
ti, uid = js.get("access_token"), (js.get("user") or {}).get("id")
_, m = http("GET", "/rest/v1/cm_miembros?select=org_id,rol,activo", ti)
ok(m == [{"org_id": C, "rol": "lector", "activo": True}], f"al registrarse, la invitación se volvió membresía: {m}")
_, n = http("GET", "/rest/v1/cm_conocimiento?select=org_id,alcance", ti)
ok(len(n) > 0 and all(x["alcance"] == "empresa" or x["org_id"] == C for x in n), f"el invitado ve {len(n)} notas: solo de empresa y de su colegio")
ok(rpc(ti, "cm_pedir", p_org=C, p_pregunta="hola")[0] >= 400, "como lector no puede pedir")
code, _ = rpc(tco, "cm_cambiar_rol", p_user=uid, p_org=C, p_rol="miembro")
_, m = http("GET", "/rest/v1/cm_miembros?select=rol", ti)
ok(code < 300 and m == [{"rol": "miembro"}], f"cm_cambiar_rol a miembro (HTTP {code})")
code, _ = rpc(tco, "cm_activar", p_user=uid, p_org=C, p_activo=False)
_, n = http("GET", "/rest/v1/cm_conocimiento?select=id", ti)
ok(code < 300 and n == [], f"desactivado: ahora ve {len(n)} notas")
ok(rpc(ti, "cm_pedir", p_org=C, p_pregunta="hola")[0] >= 400, "desactivado no puede pedir")
code, _ = http("DELETE", f"/auth/v1/admin/users/{uid}", llave=SK)
http("DELETE", f"/rest/v1/cm_invitaciones?correo=eq.{correo}", llave=SK)
print(f"    usuario e invitación de prueba borrados (HTTP {code})")

print("3. Admin de la empresa: precios, facturación, configuración, alta de cliente")
_, antes = rpc(ta, "cm_admin_precios")
previo = {p["id"]: p for p in antes}["deepseek.v3.2"]
code, _ = rpc(ta, "cm_precio_modelo", p_id="deepseek.v3.2", p_entrada=1, p_salida=2)
_, fa = rpc(ta, "cm_facturacion"); _, fc = rpc(tc, "cm_facturacion")
ra = [r for r in fa if r["org_id"] == C and r["modelo"] == "deepseek.v3.2"]; rc = [r for r in fc if r["modelo"] == "deepseek.v3.2"]
ok(code < 300 and ra and ra[0]["costo_usd"] is not None and ra[0]["precio_usd"] > ra[0]["costo_usd"],
   f"con precio de PRUEBA (1 y 2 USD por millón): admin ve costo {ra[0]['costo_usd'] if ra else None} y precio {ra[0]['precio_usd'] if ra else None} (margen {ra[0]['margen_pct'] if ra else None}%)")
ok(bool(rc) and rc[0]["costo_usd"] is None and rc[0]["margen_pct"] is None and rc[0]["precio_usd"] is not None,
   f"el cliente ve su precio ({rc[0]['precio_usd'] if rc else None}) pero no el costo ni el margen")
ok(all(r["org_id"] == C for r in fc), "la facturación del cliente solo trae su propia organización")
sin = [r for r in fa if r["modelo"] != "deepseek.v3.2"]
ok(bool(sin) and all(r["costo_usd"] is None and r["precio_usd"] is None for r in sin), "modelos sin precio capturado: costo y precio NULL (nada inventado)")
code, _ = rpc(ta, "cm_precio_modelo", p_id="deepseek.v3.2", p_entrada=previo["precio_entrada_usd_1m"], p_salida=previo["precio_salida_usd_1m"])
ok(code < 300, f"precio regresado a como estaba ({previo['precio_entrada_usd_1m']}, {previo['precio_salida_usd_1m']})")
_, o = http("GET", f"/rest/v1/cm_orgs?id=eq.{C}&select=modelo_orquestador,modelo_talacha,presupuesto_tokens_mes", ta)
_, cv = rpc(ta, "cm_consumo_visible"); mar = [x for x in cv if x["org_id"] == C][0]["margen_pct"]
code, _ = rpc(tae, "cm_config_org", p_org=C, p_orquestador=o[0]["modelo_orquestador"], p_talacha=o[0]["modelo_talacha"], p_presupuesto=o[0]["presupuesto_tokens_mes"], p_margen=mar)
ok(code < 300, f"cm_config_org acepta al admin de la empresa (mismos valores; HTTP {code})")
ok(rpc(tae, "cm_config_org", p_org=C, p_orquestador="deepseek.v3.2", p_talacha="deepseek.v3.2", p_presupuesto=1, p_margen=0)[0] >= 400, "el orquestador tiene que ser un modelo de frontera")
code, nid = rpc(ta, "cm_crear_cliente", p_nombre="Cliente de prueba (se borra)")
_, ve = http("GET", f"/rest/v1/cm_orgs?id=eq.{nid}&select=id", tc)
ok(code == 200 and ve == [], "cm_crear_cliente funciona y el Colegio no ve al cliente nuevo")
code, _ = http("DELETE", f"/rest/v1/cm_orgs?id=eq.{nid}", llave=SK)
print(f"    cliente de prueba borrado (HTTP {code})")

print("4. Las cuentas de demo pública no cambian usuarios ni presupuestos")
_, mm = http("GET", f"/rest/v1/cm_miembros?correo=eq.colegio@demo.constanza.app&select=user_id,org_id,rol,activo", llave=SK)
col = mm[0]
_, o = http("GET", f"/rest/v1/cm_orgs?id=eq.{C}&select=modelo_orquestador,modelo_talacha,presupuesto_tokens_mes", llave=SK)
code, r = rpc(ta, "cm_config_org", p_org=C, p_orquestador=o[0]["modelo_orquestador"], p_talacha=o[0]["modelo_talacha"], p_presupuesto=0, p_margen=0)
ok(code >= 400 and "demo" in str(r), f"admin de demo no baja el presupuesto del Colegio a 0 (HTTP {code})")
ok(rpc(ta, "cm_activar", p_user=col["user_id"], p_org=C, p_activo=False)[0] >= 400, "admin de demo no desactiva a la cuenta del Colegio")
ok(rpc(ta, "cm_cambiar_rol", p_user=col["user_id"], p_org=C, p_rol="lector")[0] >= 400, "admin de demo no le cambia el rol a la cuenta del Colegio")
ok(rpc(ta, "cm_invitar", p_correo="alguien@ejemplo.test", p_org=E, p_rol="admin_empresa")[0] >= 400, "admin de demo no invita a un admin nuevo")
ok(rpc(tc, "cm_invitar", p_correo="alguien@ejemplo.test", p_org=C, p_rol="admin_org")[0] >= 400, "la cuenta de demo del Colegio no invita")
_, mm2 = http("GET", f"/rest/v1/cm_miembros?correo=eq.colegio@demo.constanza.app&select=user_id,org_id,rol,activo", llave=SK)
_, o2 = http("GET", f"/rest/v1/cm_orgs?id=eq.{C}&select=modelo_orquestador,modelo_talacha,presupuesto_tokens_mes", llave=SK)
_, inv = http("GET", "/rest/v1/cm_invitaciones?correo=eq.alguien@ejemplo.test&select=correo", llave=SK)
ok(mm2 == mm and o2 == o and inv == [], f"nada cambió: Colegio sigue {mm2[0]['rol']}, activo={mm2[0]['activo']}, presupuesto {o2[0]['presupuesto_tokens_mes']}")
ok(rpc(ta, "cm_admin_precios")[0] == 200 and rpc(ta, "cm_facturacion")[0] == 200, "admin de demo sí sigue viendo precios y facturación")

for uid in propios:
    http("DELETE", f"/rest/v1/cm_miembros?user_id=eq.{uid}", llave=SK)
    code, _ = http("DELETE", f"/auth/v1/admin/users/{uid}", llave=SK)
    print(f"    admin de prueba borrado (HTTP {code})")
_, quedan = http("GET", "/rest/v1/cm_miembros?correo=like.*pruebas.hermes.test&select=correo", llave=SK)
ok(quedan == [], f"no quedan admins de prueba en la base ({len(quedan)})")

print(f"\nRESULTADO: {'TODO PASA' if not fallas else str(len(fallas)) + ' FALLAS'}")
sys.exit(1 if fallas else 0)
