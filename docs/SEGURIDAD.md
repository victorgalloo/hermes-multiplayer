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

## Lo que falta (no está hecho)

- El ocultamiento es por patrones: no detecta nombres, direcciones ni datos escritos con letras.
- Las notas de conocimiento no se enmascaran: las publica un admin y se consideran contenido aprobado.
- Las respuestas de los modelos no se revisan antes de mostrarse.
- No hay segundo factor ni inicio de sesión corporativo (SSO).
- No hay borrado automático por antigüedad ni cifrado por columna.
- Los usuarios de demo comparten una contraseña pública a propósito; todo el contenido de la demo es ficticio.
