# Seguridad y gobierno de datos

El riesgo que ataca: cuando cada persona usa su propia licencia de un asistente de IA, los datos de los
clientes quedan repartidos en cuentas personales que la empresa no ve, no puede auditar y no puede cerrar.
Hermes Multiplayer concentra todo en un solo plano de control en Supabase.

| Riesgo con licencias sueltas | Cómo se mitiga aquí | Dónde está |
| --- | --- | --- |
| Cada quien pega datos de clientes en su cuenta personal | Una sola puerta: las peticiones entran por `cm_pedir` y las llaves de los modelos viven en el servidor; el navegador solo tiene la llave pública | `supabase/schema.sql`, `worker/worker.py` |
| Datos personales viajan al proveedor del modelo | Un trigger oculta correos, CURP, tarjetas y teléfonos antes de que la petición entre a la fila; el original no se guarda | `cm_enmascarar`, `cm_proteger_tarea` |
| Un cliente ve la información de otro | RLS por organización en todas las tablas; Realtime entrega cada fila solo a quien RLS deja leerla | políticas `cm_*_ver` |
| Alguien se va y se lleva el historial | Cuentas solo por invitación; el acceso se desactiva en la base y el historial se queda en la empresa | `cm_invitar`, `cm_activar` |
| Nadie sabe quién preguntó qué ni cuánto costó | Bitácora de acciones y una fila por cada llamada a un modelo, con organización, modelo, tokens y latencia | `cm_bitacora`, `cm_uso` |
| La analítica externa recibe conversaciones | A PostHog solo salen medidas (modelo, tokens, latencia, organización); nunca el texto | `a_posthog` en `worker/worker.py` |
| Gasto sin control | Presupuesto mensual por organización y tope de tareas por hora; lo que no pasa se rechaza sin llamar a ningún modelo | `cm_pedir`, `worker/worker.py` |
| Un cliente ve el costo y el margen | Permisos por columna: costo y margen solo salen para el admin de la empresa | `cm_facturacion`, `cm_admin_precios` |

## Por qué es mejor que tener a cada quien aislado

| | Licencias sueltas (cada quien su cuenta) | Hermes Multiplayer |
| --- | --- | --- |
| Dónde quedan los datos del cliente | En la cuenta personal de cada persona | En una sola base, con permisos por organización |
| Datos personales (correo, teléfono, CURP, tarjeta) | Viajan tal cual al proveedor del modelo | Se ocultan antes de llegar a cualquier modelo |
| Cuando alguien se va de la empresa | Se lleva su historial | Se desactiva su acceso y el historial se queda |
| Quién preguntó qué y cuánto costó | No se sabe | Bitácora y una fila por cada llamada a un modelo |
| Lo que aprende una persona | Se queda en su chat | Lo usa todo el equipo, según sus permisos |
| Gasto | Una licencia por persona, sin detalle | Tokens medidos por cliente, con presupuesto y tope |
| Auditoría | Imposible: son cuentas ajenas a la empresa | Una prueba de ataques que cualquiera puede correr |

## Prueba de ataques (10-dic-2026, contra el proyecto real)

`python3 pruebas/seguridad.py` entra sin sesión y como el cliente Colegio, e intenta leer y tocar lo de la
Universidad, ver costos, subirse de rol y falsear registros. Resultado: 17 de 17 ataques bloqueados.

| Quién | Qué intenta | Resultado | Qué contestó la base |
| --- | --- | --- | --- |
| Sin sesión | Leer el conocimiento | Bloqueado | permission denied for table cm_conocimiento (HTTP 401) |
| Sin sesión | Leer las tareas | Bloqueado | permission denied for table cm_tareas (HTTP 401) |
| Sin sesión | Leer los tableros | Bloqueado | permission denied for function cm_tableros (HTTP 401) |
| Colegio | Leer las notas privadas de la Universidad | Bloqueado | 0 filas (HTTP 200) |
| Colegio | Leer las tareas de la Universidad | Bloqueado | 0 filas (HTTP 200) |
| Colegio | Leer el consumo de la Universidad | Bloqueado | 0 filas (HTTP 200) |
| Colegio | Leer la bitácora de la Universidad | Bloqueado | 0 filas (HTTP 200) |
| Colegio | Ver el costo de los modelos | Bloqueado | permission denied for table cm_modelos (HTTP 403) |
| Colegio | Ver el margen que se le cobra | Bloqueado | permission denied for table cm_orgs (HTTP 403) |
| Colegio | Ver los precios por la función del admin | Bloqueado | 0 filas (HTTP 200) |
| Colegio | Cargarle consumo falso a la Universidad | Bloqueado | permission denied for table cm_uso (HTTP 403) |
| Colegio | Renombrar a la Universidad | Bloqueado | permission denied for table cm_orgs (HTTP 403) |
| Colegio | Borrar una nota | Bloqueado | permission denied for table cm_conocimiento (HTTP 403) |
| Colegio | Pedir una tarea a nombre de la Universidad | Bloqueado | Sin permiso para pedir tareas en esta organización (HTTP 400) |
| Colegio | Subirse a admin de toda la empresa | Bloqueado | No puedes cambiar tu propio rol (HTTP 400) |
| Colegio | Publicar una nota para toda la empresa | Bloqueado | Solo el admin de la empresa publica para toda la empresa (HTTP 400) |
| Colegio | Escribir en la bitácora a mano | Bloqueado | permission denied for function cm_log (HTTP 403) |

La misma prueba se puede correr desde la pantalla: pestaña Ciberseguridad, botón «Atacar ahora» (8 intentos con tu
propia sesión). La prueba no cubre ataques a la red, al navegador ni a las cuentas de Supabase y AWS.

## Lo que falta (no está hecho)

- El ocultamiento es por patrones: no detecta nombres, direcciones ni datos escritos con letras.
- Las notas de conocimiento no se enmascaran: las publica un admin y se consideran contenido aprobado.
- Las respuestas de los modelos no se revisan antes de mostrarse.
- No hay segundo factor ni inicio de sesión corporativo (SSO).
- No hay borrado automático por antigüedad ni cifrado por columna.
- Los usuarios de demo comparten una contraseña pública a propósito; todo el contenido de la demo es ficticio.
