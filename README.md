# Hermes Multiplayer · backed by Supabase

**Un agente, muchos equipos: usuarios, permisos, conocimiento compartido y tokens medidos por cliente.**

*One agent, many teams: users, permissions, shared knowledge and per-tenant token metering — built on Supabase.*

Demo: https://victorgalloo.github.io/constanza-multiplayer/

## Cómo funciona
- **Supabase** es el plano de control: Auth (usuarios reales), Postgres con RLS (gobierno de datos) y Realtime (tablero en vivo).
- **Multitenant interno:** una empresa raíz; debajo áreas internas y clientes. Cada org elige su modelo de talacha.
- **Conocimiento compartido:** las notas de alcance «empresa» las lee todo mundo; las de alcance «org» solo esa org. Un cliente nunca ve lo de otro cliente.
- **Claude orquesta, un modelo abierto hace la talacha** (Amazon Bedrock `converse`). El trabajador guarda los tokens reales de cada llamada en `cm_uso`: esa es la base de la facturación.
- **Nadie escribe directo** en tareas, uso, miembros u orgs: todo pasa por funciones `security definer` que validan rol y dejan renglón en `cm_bitacora`.

## Archivos
- `supabase/schema.sql` — tablas `cm_*`, RLS, funciones, Realtime (idempotente).
- `supabase/seed.sql` — empresa demo, áreas, 2 clientes ficticios, modelos, notas de ejemplo.
- `setup.sh` — aplica el esquema, configura Auth, crea usuarios demo y prueba RLS.
- `index.html`, `app.js`, `styles.css`, `config.js` — sitio estático (supabase-js por CDN).
- `worker/worker.py` — trabajador (stdlib + boto3).

Hecho en el Supabase Builder Day CDMX · Auth + Database (RLS) + Realtime.
