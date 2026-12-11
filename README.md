# Hermes Multiplayer · backed by Supabase

[![Así crece la base de conocimiento de una empresa](media/conocimiento-crece.gif)](https://victorgalloo.github.io/hermes-multiplayer/os.html)

*Así crece el conocimiento: los primeros 5 segundos son la demo de hoy; el resto es una proyección ilustrativa. Toca el video para abrir el [escritorio interactivo](https://victorgalloo.github.io/hermes-multiplayer/os.html).*

**Un agente, muchos equipos: usuarios, permisos, conocimiento compartido y tokens medidos por cliente.**

*One agent, many teams: users, permissions, shared knowledge and per-tenant token metering — built on Supabase.*

Demo: https://victorgalloo.github.io/hermes-multiplayer/

**Video (58 s): cómo se construyó en el evento y la app funcionando** → https://victorgalloo.github.io/hermes-multiplayer/media/hermes-multiplayer.mp4

[![Video de 58 segundos: el repositorio creciendo y la app funcionando](media/hermes-multiplayer.jpg)](https://victorgalloo.github.io/hermes-multiplayer/media/hermes-multiplayer.mp4)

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
- `index.html`, `app.js`, `admin.js`, `styles.css`, `config.js` — sitio estático sin build (supabase-js por CDN).
- `worker/worker.py` — trabajador (stdlib + boto3).
- `worker-rs/` — motor «Strands»: segundo trabajador en Rust; Claude es un agente de Strands con solo dos herramientas (notas de su organización y un modelo abierto). Se enciende por organización; detalle en `docs/ARQUITECTURA.md` §11.
- `pruebas/punta_a_punta.py` — prueba real por REST contra el proyecto (solo lee `config.js`, que es público).

## Cómo se corre
1. `./setup.sh` — aplica esquema y semilla, crea los usuarios de demo, escribe `config.js` y prueba RLS.
2. `python3 worker/worker.py` — el trabajador (necesita credenciales de AWS con acceso a Bedrock en `us-east-1`).
3. `python3 pruebas/punta_a_punta.py` (23 comprobaciones) y `python3 pruebas/administracion.py` (22): terminan en «TODO PASA» o dicen cuál falló.

## Qué quedó probado (10-dic-2026, contra el proyecto real)
- Una tarea del Colegio: 4 pasos en 13 s; 863 tokens de modelo de frontera (Claude) + 345 de modelo abierto (DeepSeek V3.2), tal como los devolvió Bedrock.
- Una tarea de la Universidad: mismo orquestador, **otro** modelo de talacha (Qwen3 Next 80B): 730 + 364 tokens.
- El usuario del Colegio ve 0 notas, 0 tareas y 0 renglones de consumo de la Universidad, ni pidiéndolos por id.
- Un lector lee, pero `cm_pedir` lo rechaza. Quien se registra sin invitación ve 0 renglones de todo.
- Nadie escribe directo en `cm_uso` ni `cm_tareas` (HTTP 403). Un cliente no puede leer el costo por modelo ni el margen (permisos por columna, HTTP 403).
- Realtime con RLS: mientras corría una tarea del Colegio, su usuario recibió 12 eventos (`cm_tareas` y `cm_uso`); el de la Universidad, escuchando al mismo tiempo, recibió 0.

Hecho en el Supabase Builder Day CDMX · Auth + Database (RLS) + Realtime.

## Arquitectura

```mermaid
flowchart LR
  Persona["Persona en su navegador"]
  Sitio["Sitio estático en GitHub Pages"]
  subgraph Supabase["Supabase, el plano de control"]
    Auth["Auth, usuarios reales"]
    Base["Postgres con RLS, tablas cm_"]
    Vivo["Realtime, tablero en vivo"]
  end
  Trabajador["Trabajador en servidor, worker.py"]
  subgraph Bedrock["Amazon Bedrock"]
    Claude["Claude, el orquestador"]
    Abierto["Modelo abierto, la talacha"]
  end
  Persona --> Sitio
  Sitio -->|"entra con correo y contraseña"| Auth
  Sitio -->|"lee con RLS y llama funciones cm_"| Base
  Base --> Vivo
  Vivo -->|"cambios de tareas, consumo y notas"| Sitio
  Trabajador -->|"toma tareas en fila"| Base
  Trabajador -->|"pide plan y respuesta final"| Claude
  Trabajador -->|"manda subtareas con notas permitidas"| Abierto
  Trabajador -->|"guarda tokens medidos en cm_uso"| Base
  Medidas["PostHog LLM Analytics, opcional"]
  Trabajador -.->|"solo medidas, sin texto"| Medidas
```

- [Arquitectura completa](docs/ARQUITECTURA.md): piezas, jerarquía de empresa, áreas y clientes, recorrido de una tarea, modelo de datos, roles y permisos, gobierno de datos, facturación de tokens y qué falta para producción.
- [Cómo lo hicimos](docs/COMO-LO-HICIMOS.md): quién hizo qué, línea de tiempo con horas reales, qué se probó con números y capturas del avance.
