# Baúl de contraseñas

Para implementar a un cliente hacen falta sus contraseñas (WhatsApp Business, Meta, calendarios). El baúl deja que
el cliente las entregue sin que ninguna persona las vea: solo el agente las abre, y cada uso queda registrado.

## Cómo funciona

1. El admin del cliente escribe la contraseña en la pantalla. El navegador la cifra con la llave pública del agente
   (RSA-OAEP, SHA-256) antes de enviarla. A la base solo llega el sobre cerrado.
2. La base rechaza cualquier cosa que no sea un sobre cifrado y guarda el sobre en Supabase Vault (segunda capa de
   cifrado). En la tabla `cm_baul` solo quedan metadatos: servicio, usuario, quién la guardó, cuántas veces se usó.
3. Para usarla, el agente llama a `cm_baul_usar(id, motivo)` con la llave de servicio. Sin motivo no se abre. La base
   suma el uso y lo anota en la bitácora del cliente.
4. El agente abre el sobre con su llave privada, que solo vive en su servidor (`worker/baul.py`), y entrega la
   contraseña a la herramienta que la teclea (navegador o API). No pasa por el prompt de ningún modelo.
5. El cliente ve en su pantalla qué guardó, cuántas veces la usó el agente y cuándo, y la puede borrar.

## Quién puede qué

| | Guardar | Ver que existe | Leer la contraseña | Borrar |
| --- | --- | --- | --- | --- |
| Admin del cliente | Sí | Sí | No | Sí |
| Admin de la empresa | Sí | Sí | No | Sí |
| Miembro o lector | No | No | No | No |
| Otro cliente | No | No | No | No |
| Un modelo | No | No | No | No |
| El agente | No | Sí | Sí, con motivo y registro | No |

## Prueba (10-dic-2026, contra el proyecto real, corrida en el servidor del agente)

`python3 pruebas/baul.py` guarda una contraseña inventada, intenta sacarla por diez caminos y la borra.
Resultado: 10 de 10 intentos bloqueados; el agente sí la abrió y el uso quedó en la bitácora.

| Quién | Qué intenta | Resultado | Qué pasó |
| --- | --- | --- | --- |
| Sin sesión | Leer el baúl | Bloqueado | permission denied for table cm_baul (HTTP 401) |
| Sin sesión | Abrir la contraseña | Bloqueado | permission denied for function cm_baul_usar (HTTP 401) |
| Colegio (dueño) | Leer la columna del secreto | Bloqueado | permission denied for table cm_baul (HTTP 403) |
| Colegio (dueño) | Abrir su propia contraseña | Bloqueado | permission denied for function cm_baul_usar (HTTP 403) |
| Colegio (dueño) | Leer el almacén cifrado por la API | Bloqueado | Invalid schema: vault (HTTP 406) |
| Colegio (dueño) | Guardar una contraseña sin cifrar | Bloqueado | El baúl solo recibe la contraseña ya cifrada en tu navegador (HTTP 400) |
| Admin de la empresa | Abrir la contraseña del cliente | Bloqueado | permission denied for function cm_baul_usar (HTTP 403) |
| Universidad | Ver qué guardó el Colegio | Bloqueado | 0 filas (HTTP 200) |
| Universidad | Borrar la contraseña del Colegio | Bloqueado | Sin permiso para borrar esa contraseña (HTTP 400) |
| Ventas (miembro) | Guardar en el baúl del Colegio | Bloqueado | Solo un admin de esta organización guarda contraseñas en su baúl (HTTP 400) |
| Colegio (dueño) | Ver que existe (servicio, usuario, usos) | Sí puede | solo metadatos, sin la contraseña |
| Agente | Abrir la contraseña con su llave | Sí puede | coincide con la que se guardó |
| Colegio (dueño) | Ver en la bitácora que el agente la usó | Sí puede | prueba automática del baúl |
| Colegio (dueño) | Borrarla del baúl | Sí puede | ya no existe |

## Límites

- Quien administra el servidor del agente tiene acceso al archivo de la llave privada. El baúl quita de en medio a
  los usuarios, a los admins y a quien administre la base, no a quien administre ese servidor.
- El agente que hace la implementación con esas contraseñas todavía no está construido; hoy existen el baúl y la
  función con la que el agente las abre.
- No guarda códigos de verificación en dos pasos: esos los sigue dando el cliente en el momento.
- La llave del agente es una sola para todos los clientes y no hay rotación automática.
- Las cuentas de demo son públicas: ahí solo deben guardarse contraseñas inventadas.
