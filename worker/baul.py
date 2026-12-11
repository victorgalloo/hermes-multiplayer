#!/usr/bin/env python3
"""Baúl de contraseñas, lado del agente. Es el único lugar donde una contraseña del baúl queda en claro.

abrir(id, motivo) pide el sobre a Supabase con la llave de servicio (la base anota el uso y el motivo en la bitácora)
y lo abre con la llave privada del agente, que solo vive en este servidor. El resultado se entrega a la herramienta
que lo teclea (navegador o API); nunca se escribe en un prompt, en un log ni en la base.

Uso de prueba, sin mostrar la contraseña:  python3 worker/baul.py <id> "<motivo>"   → imprime largo y huella SHA-256."""
import hashlib, json, os, re, subprocess, sys, urllib.request, urllib.error

CONF = os.path.expanduser("~/.config/supabase-builderday")
PRIVADA = os.path.join(CONF, "baul_privada.pem")


def _url():
    aqui = os.path.dirname(os.path.abspath(__file__))
    cfg = open(os.path.join(aqui, "..", "config.js")).read()
    return re.search(r'url:\s*"([^"]+)"', cfg).group(1)


def abrir(secreto_id, motivo):
    llave = open(os.path.join(CONF, "service_key")).read().strip()
    req = urllib.request.Request(_url() + "/rest/v1/rpc/cm_baul_usar", method="POST",
                                 data=json.dumps({"p_id": secreto_id, "p_motivo": motivo}).encode(),
                                 headers={"apikey": llave, "Authorization": "Bearer " + llave, "Content-Type": "application/json",
                                          "User-Agent": "hermes-multiplayer-agente/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            sobre = json.loads(r.read())
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"La base no entregó el sobre: HTTP {e.code} {e.read().decode()[:200]}")
    p = subprocess.run(["openssl", "pkeyutl", "-decrypt", "-inkey", PRIVADA, "-pkeyopt", "rsa_padding_mode:oaep",
                        "-pkeyopt", "rsa_oaep_md:sha256", "-pkeyopt", "rsa_mgf1_md:sha256"],
                       input=__import__("base64").b64decode(sobre), capture_output=True)
    if p.returncode:
        raise RuntimeError("No pude abrir el sobre con la llave del agente")
    return p.stdout.decode()


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    claro = abrir(sys.argv[1], sys.argv[2])
    print(json.dumps({"largo": len(claro), "huella": hashlib.sha256(claro.encode()).hexdigest()[:16]}))
