# Arquitectura de Hermes Multiplayer · backed by Supabase

**Un agente, muchos equipos: usuarios, permisos, conocimiento compartido y tokens medidos por cliente.**

Este documento explica cómo está armado el proyecto, pensado para alguien que no programa.
Todo lo que dice sale del código de este repositorio; cada cifra trae su fuente (el archivo).
Lo que está en el diseño pero todavía no está en el código va marcado como **«planeado»**.

Qué ya existe y qué sigue planeado: sección 9. Cómo se construyó, con horas y capturas: [COMO-LO-HICIMOS.md](COMO-LO-HICIMOS.md).

## 1. La idea en un minuto

Hermes es un agente de inteligencia artificial. «Multiplayer» quiere decir que **muchos equipos lo usan al
mismo tiempo sin pisarse**: una empresa, sus áreas internas y sus clientes. Cada equipo tiene:

- sus propios usuarios y permisos,
- su propio modelo de IA para el trabajo pesado (la «talacha») y su tope mensual de tokens,
- acceso al conocimiento que la empresa comparte con todos, más el suyo propio, que nadie más ve,
- y su consumo medido llamada por llamada, para poder facturarlo.

«Backed by Supabase» quiere decir que Supabase es el plano de control: ahí viven los usuarios, los permisos, los
datos y el aviso en vivo a la pantalla.

## 2. Las piezas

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

| Pieza | Qué hace | Dónde está en el repo |
|---|---|---|
| **Sitio estático** | La única pantalla. No tiene servidor propio: son archivos que GitHub Pages entrega tal cual. Habla directo con Supabase usando la llave pública. | `index.html`, `app.js`, `admin.js`, `styles.css`, `config.js` |
| **Supabase Auth** | Usuarios reales con correo y contraseña. Cada petición lleva la identidad de quien la hace. | Configurado por `setup.sh` |
| **Postgres con RLS** | Guarda todo (tablas `cm_*`) y **decide renglón por renglón qué puede ver cada quien**. Esa es la parte de gobierno de datos. | `supabase/schema.sql` |
| **Realtime** | Avisa al navegador cuando cambia una tarea, se registra consumo o llega una nota nueva, para que la pantalla se mueva sola. | Final de `supabase/schema.sql`: publicación `supabase_realtime` con `cm_tareas`, `cm_uso` y `cm_conocimiento` |
| **Trabajador** | Programa que corre en un servidor nuestro. Toma las tareas en fila, llama a los modelos y anota los tokens. Es el único que usa la llave de servicio, que nunca está en el repo. | `worker/worker.py` |
| **PostHog LLM Analytics** (opcional) | Recibe una copia de las medidas de cada llamada: modelo, tokens, latencia y organización. El texto de la pregunta, las notas y la respuesta no salen de Supabase. | `worker/worker.py`, función `a_posthog` |
| **Modelos por Bedrock** | Claude (modelo de frontera) planea y redacta la respuesta final; un modelo abierto hace las subtareas. | Catálogo en la tabla `cm_modelos`, cargado por `supabase/seed.sql` |

Por qué así: la llave que vive en el navegador es pública a propósito y **solo puede hacer lo que RLS permita**.
Todo lo delicado (llamar modelos, escribir consumo) pasa del lado del servidor.

## 3. La jerarquía: empresa, áreas y clientes

Hay una empresa raíz. Debajo cuelgan **áreas internas** y **clientes**. Las tres cosas son renglones de la misma
tabla (`cm_orgs`) con un `tipo` distinto y un `padre_id` que apunta a la empresa.

```mermaid
flowchart TD
  Empresa["SuperLeads demo, empresa raíz"]
  Ventas["Ventas, área interna"]
  Operaciones["Operaciones, área interna"]
  Colegio["Colegio Ejemplo Norte, cliente"]
  Universidad["Universidad Ejemplo Sur, cliente"]
  Compartido["Conocimiento de toda la empresa"]
  NotaVentas["Notas solo de Ventas"]
  NotaColegio["Notas solo del Colegio"]
  NotaUniversidad["Notas solo de la Universidad"]
  Empresa --> Ventas
  Empresa --> Operaciones
  Empresa --> Colegio
  Empresa --> Universidad
  Empresa --- Compartido
  Compartido -.->|"lo leen todos"| Ventas
  Compartido -.->|"lo leen todos"| Operaciones
  Compartido -.->|"lo leen todos"| Colegio
  Compartido -.->|"lo leen todos"| Universidad
  Ventas --- NotaVentas
  Colegio --- NotaColegio
  Universidad --- NotaUniversidad
```

Datos de la demo (todo ficticio; fuente: `supabase/seed.sql`):

| Organización | Tipo | Orquestador | Modelo de talacha | Tope de tokens al mes | Margen |
|---|---|---|---|---|---|
| SuperLeads (demo) | empresa | Claude Fable 5.2 | GPT-OSS 120B | 500,000 | 30 % |
| Ventas | área | Claude Fable 5.2 | GPT-OSS 120B | 200,000 | 0 % |
| Operaciones | área | Claude Fable 5.2 | DeepSeek V3.2 | 200,000 | 0 % |
| Colegio Ejemplo Norte | cliente | Claude Fable 5.2 | DeepSeek V3.2 | 150,000 | 30 % |
| Universidad Ejemplo Sur | cliente | Claude Fable 5.2 | Qwen3 Next 80B | 150,000 | 40 % |

Tres reglas que salen de ahí:

1. **Cada organización tiene su modelo y su tope.** Los dos clientes de la demo usan modelos de talacha distintos.
   Solo el administrador de la empresa los cambia (función `cm_config_org`).
2. **El conocimiento de la empresa baja a todos.** Una nota con alcance `empresa` la lee cualquier usuario activo de
   cualquier organización que cuelgue de esa empresa. La semilla trae 2 de estas.
3. **Lo de cada organización está aislado.** Una nota con alcance `org` solo la lee esa organización (y el
   administrador de la empresa). El Colegio no puede leer la nota de la Universidad ni la de Ventas. La semilla trae
   una nota propia del Colegio, una de la Universidad y una de Ventas.

Un cliente nuevo se da de alta con `cm_crear_cliente`: nace colgado de la empresa, hereda de ella el orquestador,
el modelo de talacha y el margen, y arranca con un tope de 100,000 tokens al mes (fuente: `supabase/schema.sql`,
función `cm_crear_cliente`).

## 4. El recorrido de una tarea

De que alguien pide algo a que su consumo queda medido y aparece en pantalla:

```mermaid
sequenceDiagram
  autonumber
  participant Persona
  participant Sitio as Sitio en el navegador
  participant Base as Supabase Postgres con RLS
  participant Vivo as Supabase Realtime
  participant Trabajador as Trabajador en servidor
  participant Claude as Claude en Bedrock
  participant Abierto as Modelo abierto en Bedrock
  Persona->>Sitio: Escribe su pregunta
  Sitio->>Base: Llama cm_pedir con la organización y la pregunta
  Base->>Base: Valida rol, largo y presupuesto del mes
  Base->>Base: Oculta correos, CURP, tarjetas y teléfonos de la pregunta
  Base->>Base: Crea la tarea en fila y anota en la bitácora
  Base-->>Vivo: Cambio en cm_tareas
  Vivo-->>Sitio: La tarea aparece en la lista
  Trabajador->>Base: Toma la tarea en fila más vieja
  Trabajador->>Base: Revisa tope por hora, presupuesto y modelos
  Trabajador->>Base: Junta las notas permitidas para esa organización
  Trabajador->>Claude: Pide un plan de 1 a 3 subtareas
  Claude-->>Trabajador: Plan y tokens usados
  Trabajador->>Base: Guarda tokens en cm_uso y el plan en la tarea
  Trabajador->>Abierto: Manda cada subtarea con las notas
  Abierto-->>Trabajador: Resultado y tokens usados
  Trabajador->>Base: Guarda tokens en cm_uso y avanza el plan
  Trabajador->>Claude: Pide la respuesta final corta
  Claude-->>Trabajador: Respuesta y tokens usados
  Trabajador->>Base: Guarda tokens, respuesta y estado lista
  Base-->>Vivo: Cambios en cm_tareas y cm_uso
  Vivo-->>Sitio: Pasos, tokens y respuesta en vivo
```

Lo que hace la base antes de aceptar la tarea (`supabase/schema.sql`, función `cm_pedir`):

- Un `lector`, o alguien sin membresía en esa organización, **no puede pedir**: la función responde «Sin permiso
  para pedir tareas en esta organización».
- La pregunta debe medir de 1 a 400 caracteres.
- Si el consumo del mes ya alcanzó el tope de la organización, la tarea se guarda como `rechazada` con el motivo
  «Presupuesto del mes agotado» y queda renglón en la bitácora. No se llama a ningún modelo.
- **Datos personales fuera de los modelos.** Antes de que la tarea entre a la fila, un disparador
  (`cm_proteger_tarea`, con la función `cm_enmascarar`) cambia correos, CURP, números de tarjeta y teléfonos por
  una marca como «[correo oculto]». El texto original no se guarda; en la bitácora queda solo qué tipo de dato se
  ocultó y cuántos.
- Una tarea pasa por estos estados: `en_fila` → `trabajando` → `lista`, o `rechazada` con su motivo.

Lo que hace el trabajador con cada tarea (`worker/worker.py`):

1. **La toma.** Cada 2 segundos busca la tarea `en_fila` más vieja y la marca `trabajando`. El cambio solo procede
   si la tarea seguía en fila, así dos trabajadores no agarran la misma.
2. **Revisa tres candados.** Tope de 150 tareas por hora en toda la plataforma; presupuesto del mes de la
   organización (se revisa otra vez, además de la revisión de `cm_pedir`); y que la organización tenga un
   orquestador de tipo `frontera` y un modelo de talacha activos. Si alguno falla, la tarea queda `rechazada` con
   su motivo.
3. **Junta el conocimiento permitido.** Solo pide dos cosas a la base: las notas de alcance `empresa` de la empresa
   raíz y las notas de alcance `org` de la organización de la tarea. De ahí escoge hasta 3 por coincidencia de
   palabras con la pregunta; si ninguna coincide, toma las 2 primeras.
4. **Claude arma el plan**: de 1 a 3 subtareas. Claude solo ve los títulos de las notas, no su contenido.
5. **El modelo abierto de esa organización resuelve cada subtarea**, con el contenido de las notas y la orden de no
   inventar: si el dato no está, contesta «No está en las notas».
6. **Claude redacta la respuesta final** con los resultados.
7. **Después de cada llamada** guarda un renglón en `cm_uso` con los tokens que reportó Bedrock y cuánto tardó, y
   actualiza el `plan` de la tarea, para que cada paso se vea en pantalla en cuanto termina. Si hay llave de
   PostHog configurada, manda además las medidas de esa llamada (sin texto) y anota en el renglón si PostHog la
   aceptó.
8. **Cierra** la tarea como `lista` y deja en la bitácora el total de tokens, los dos modelos y el número de pasos.

Cada llamada va por la API `converse` de Bedrock en la región `us-east-1`, con un máximo de 400 tokens de
respuesta. Si algo truena, la tarea queda `rechazada` con un motivo legible y el detalle técnico se queda en el
registro del trabajador, no en pantalla. Al arrancar, el trabajador rechaza las tareas que llevaban más de 5
minutos en `trabajando` (se quedaron colgadas en un reinicio).

En la pantalla (`app.js`): la lista de tareas se suscribe a los cambios de `cm_tareas` y `cm_uso` por Realtime, y
la sección de conocimiento a los de `cm_conocimiento`: una nota nueva aparece sola, con la etiqueta «Llegó en vivo».
Como red de seguridad, si Realtime no conecta o hay tareas en curso, también consulta cada 4 segundos. Cada paso
muestra qué modelo lo hizo, sus tokens de entrada y de salida, y un «Ver qué hizo». La sección «Tableros» resume
todo en cinco pestañas (Decisiones, Operación, Administración, Devs y Ciberseguridad); en Devs está la analítica
por modelo: llamadas, tokens y latencia media de lo que tu rol puede leer.

## 5. Modelo de datos

Ocho tablas, todas con el prefijo `cm_` y todas con RLS encendido (fuente: `supabase/schema.sql`).

```mermaid
flowchart TD
  Orgs["cm_orgs, empresa, áreas y clientes"]
  Miembros["cm_miembros, quién pertenece a qué y con qué rol"]
  Invitaciones["cm_invitaciones, correos invitados"]
  Usuarios["auth.users, cuentas de Supabase Auth"]
  Conocimiento["cm_conocimiento, notas"]
  Tareas["cm_tareas, lo que se le pide a Hermes"]
  Uso["cm_uso, tokens de cada llamada"]
  Modelos["cm_modelos, catálogo y precios"]
  Bitacora["cm_bitacora, auditoría"]
  Orgs -->|"padre_id"| Orgs
  Orgs --> Miembros
  Usuarios --> Miembros
  Orgs --> Invitaciones
  Invitaciones -.->|"al registrarse se vuelve membresía"| Miembros
  Orgs --> Conocimiento
  Orgs --> Tareas
  Tareas --> Uso
  Orgs --> Uso
  Modelos -.->|"modelo de cada llamada"| Uso
  Modelos -.->|"orquestador y talacha de cada org"| Orgs
  Orgs -.-> Bitacora
```

| Tabla | Qué guarda | Campos clave |
|---|---|---|
| `cm_orgs` | La empresa, sus áreas y sus clientes | `tipo` (`empresa`, `area`, `cliente`), `padre_id`, `modelo_orquestador`, `modelo_talacha`, `presupuesto_tokens_mes`, `margen_pct` |
| `cm_miembros` | Qué usuario pertenece a qué organización | `user_id`, `org_id`, `rol`, `activo` |
| `cm_invitaciones` | Correos invitados que aún no se registran | `correo`, `org_id`, `rol`, `usada` |
| `cm_modelos` | Catálogo de modelos | `id` (el de Bedrock), `tipo` (`frontera`, `abierto`), `precio_entrada_usd_1m`, `precio_salida_usd_1m` |
| `cm_conocimiento` | Notas de la base de conocimiento | `org_id`, `alcance` (`empresa`, `org`), `titulo`, `contenido` |
| `cm_tareas` | Cada cosa que se le pide a Hermes | `org_id`, `pregunta`, `estado`, `plan` (los pasos), `respuesta`, `motivo` |
| `cm_uso` | Un renglón por llamada a un modelo | `tarea_id`, `org_id`, `modelo`, `papel` (`orquestador`, `talacha`), `tokens_entrada`, `tokens_salida`, `ms` (cuánto tardó), `en_posthog` |
| `cm_bitacora` | Auditoría: quién hizo qué | `org_id`, `actor`, `accion`, `detalle` |

Dos detalles: `cm_uso.modelo` guarda el identificador del modelo como texto y `cm_bitacora.org_id` no tiene llave
foránea; esas dos relaciones son por valor, la base no las obliga.

## 6. Roles y permisos

Hay cuatro roles (fuente: `supabase/schema.sql`, columna `rol` de `cm_miembros`):

- **`admin_empresa`**: administra todo lo que cuelga de su empresa.
- **`admin_org`**: administra solo su organización (un área o un cliente).
- **`miembro`**: pide tareas y lee.
- **`lector`**: solo lee.

Quien no tiene membresía activa no ve nada: sin política que lo permita, RLS no entrega ningún renglón.

**Quién ve qué** (políticas de lectura):

| Dato | `admin_empresa` | `admin_org` | `miembro` | `lector` |
|---|---|---|---|---|
| Organizaciones | Todas las de su empresa | La suya y la empresa raíz | La suya y la empresa raíz | La suya y la empresa raíz |
| Margen de cada organización | Sí | No | No | No |
| Usuarios | Todos los de su empresa | Los de su organización | Solo su propio renglón | Solo su propio renglón |
| Invitaciones | Todas las de su empresa | Las de su organización | No | No |
| Catálogo de modelos, sin precios | Sí | Sí | Sí | Sí |
| Precio de costo de los modelos | Sí | No | No | No |
| Notas de toda la empresa | Sí | Sí | Sí | Sí |
| Notas propias de una organización | Las de todas | Solo las de la suya | Solo las de la suya | Solo las de la suya |
| Tareas y consumo | Los de todas | Solo los de la suya | Solo los de la suya | Solo los de la suya |
| Analítica de modelos | La de todas | Solo la de la suya | Solo la de la suya | Solo la de la suya |
| Tableros, solo conteos y sumas | Los de todas | Solo los de la suya | Solo los de la suya | Solo los de la suya |
| Últimos eventos con el usuario que los hizo | Los de todas | Solo los de la suya | No | No |
| Su precio final, ya con margen | Sí | El de la suya | El de la suya | El de la suya |
| Bitácora | La de todas | Solo la de la suya | No | No |

Hubo una excepción a la fila de consumo, ya cerrada: ver «Una fuga chica, encontrada y cerrada el mismo día» en la sección 10.

**Quién puede hacer qué** (cada acción es una función de la base; no hay otra forma de escribir):

| Acción | Función | `admin_empresa` | `admin_org` | `miembro` | `lector` |
|---|---|---|---|---|---|
| Pedirle algo a Hermes | `cm_pedir` | Sí, en cualquier organización de su empresa | Sí, en la suya | Sí, en la suya | No |
| Invitar usuarios | `cm_invitar` | Sí | Sí, a la suya | No | No |
| Cambiar el rol de alguien | `cm_cambiar_rol` | Sí | Sí, en la suya | No | No |
| Activar o desactivar a alguien | `cm_activar` | Sí | Sí, en la suya | No | No |
| Nombrar otro `admin_empresa` | `cm_invitar`, `cm_cambiar_rol` | Sí, solo en la empresa raíz | No | No | No |
| Guardar nota para toda la empresa | `cm_guardar_nota` | Sí | No | No | No |
| Guardar nota de una organización | `cm_guardar_nota` | Sí | Sí, en la suya | No | No |
| Elegir modelos, tope y margen | `cm_config_org` | Sí | No | No | No |
| Capturar precios de modelos | `cm_precio_modelo` | Sí | No | No | No |
| Dar de alta un cliente | `cm_crear_cliente` | Sí | No | No | No |

Candados extra que están en esas funciones: nadie puede cambiar su propio rol ni desactivarse a sí mismo; un
`admin_org` no puede tocar a un `admin_empresa`; el orquestador tiene que ser un modelo de tipo `frontera`.

Un usuario desactivado pierde todo al instante: las funciones de apoyo solo cuentan membresías activas.

Usuarios de la demo (fuente: `setup.sh`): un `admin_empresa` en la empresa, un `miembro` en Ventas, un `admin_org`
en el Colegio, un `miembro` en la Universidad y un `lector` en la Universidad. El lector no tiene botón en
pantalla; sirve para probar que un lector no puede pedir tareas.

## 7. Gobierno de datos

**RLS** (seguridad a nivel de renglón) es una función de Postgres: la base revisa cada renglón contra una regla
antes de entregarlo, usando la identidad de quien pregunta. No depende de que la pantalla «se porte bien»: aunque
alguien llame a la base por fuera del sitio con su propia sesión, recibe lo mismo.

```mermaid
flowchart TD
  Pregunta["Usuario del Colegio pide las notas"]
  Identidad["Supabase Auth dice quién es"]
  Regla["Política cm_con_ver revisa cada nota"]
  Empresa{"Es de alcance empresa y de mi empresa raíz"}
  Propia{"Es de alcance org y de mi organización"}
  Entrega["Se entrega"]
  Oculta["No existe para este usuario"]
  Pregunta --> Identidad --> Regla --> Empresa
  Empresa -->|"sí"| Entrega
  Empresa -->|"no"| Propia
  Propia -->|"sí"| Entrega
  Propia -->|"no"| Oculta
```

Cómo está hecho (todo en `supabase/schema.sql`):

1. **RLS encendido en las ocho tablas.** Sin política que lo permita, no hay acceso. Quien no ha entrado (`anon`) no
   tiene permiso sobre ninguna tabla.
2. **Por qué un cliente no lee lo de otro.** La política de notas (`cm_con_ver`) solo deja pasar dos cosas: notas de
   alcance `empresa` de mi empresa raíz, y notas de alcance `org` de una organización donde soy miembro activo o
   que administro. Una nota de la Universidad no cumple ninguna de las dos para un usuario del Colegio. Las
   políticas de tareas (`cm_tareas_ver`) y de consumo (`cm_uso_ver`) siguen la misma lógica.
3. **Nadie escribe directo.** A los usuarios se les quitó el permiso de insertar, modificar y borrar en las ocho
   tablas. Toda escritura pasa por las funciones de la sección 6.
4. **Funciones `security definer`.** Corren con permisos del dueño de la base, no del usuario; por eso pueden
   escribir donde el usuario no puede. A cambio, cada una empieza validando quién llama (`auth.uid()`) y su rol, y
   si no le toca, responde con error. Las funciones de apoyo (`cm_raiz`, `cm_mis_orgs`, `cm_mi_empresa`,
   `cm_es_admin_empresa`, `cm_es_admin_de`, `cm_mi_rol`) también lo son, para que una política pueda consultar
   membresías sin llamarse a sí misma en círculo.
5. **Costos y márgenes, ocultos por columna.** Un usuario normal no puede leer `margen_pct` de `cm_orgs` ni los
   precios de `cm_modelos`: el permiso de lectura se dio columna por columna. Esos datos solo salen por
   `cm_admin_precios` y `cm_facturacion`, que los entregan únicamente al `admin_empresa`.
6. **Registro con invitación.** Al crearse una cuenta, el disparador `cm_al_registrarse` busca invitaciones para
   ese correo y las convierte en membresía. Quien se registra sin invitación entra, pero no ve nada.
7. **Bitácora.** Cada función de escritura deja un renglón en `cm_bitacora` con quién, qué y cuándo. Acciones que
   se registran: `tarea_pedida`, `tarea_rechazada_presupuesto`, `invitacion`, `invitacion_usada`,
   `miembro_agregado`, `rol_cambiado`, `miembro_activado`, `miembro_desactivado`, `org_configurada`,
   `precio_capturado`, `nota_guardada`, `cliente_creado`, `dato_sensible_ocultado`; y las del trabajador, `tarea_lista` y `tarea_rechazada`. Los usuarios no pueden escribir ni borrar la bitácora;
   solo la leen los administradores de cada organización.
8. **El trabajador es la excepción vigilada.** Usa la llave de servicio, que se salta RLS, y por eso vive solo en
   el servidor y nunca en el repo ni en el navegador. Él mismo acota qué notas pide (paso 3 de la sección 4).
9. **Lo que llega en vivo también pasa por RLS.** Las tres tablas que se transmiten por Realtime (`cm_tareas`,
   `cm_uso`, `cm_conocimiento`) usan las mismas políticas: Supabase Realtime revisa la política de lectura por cada
   persona suscrita, así que una nota nueva solo le aparece a quien podría leerla. La pantalla lo dice tal cual:
   avisa cuántas notas existen en la empresa que no son para tu rol.
10. **Datos personales ocultos antes de la fila.** Como se explica en la sección 4, correos, CURP, tarjetas y
    teléfonos se ocultan en la base antes de que cualquier modelo vea la pregunta. La pestaña «Ciberseguridad» de los
    tableros sale de la función `cm_seguridad`: solo conteos (datos ocultados, llamadas registradas, tareas
    frenadas, accesos activos y desactivados) y solo de las organizaciones que puedes ver. Las otras pestañas
    salen de `cm_tableros`, con la misma regla; ahí el costo solo sale para el `admin_empresa` y los eventos con
    nombre de usuario solo para quien administra esa organización. Los
    riesgos que cubre, uno por uno, están en [SEGURIDAD.md](SEGURIDAD.md).
11. **Qué sale de Supabase.** Solo dos cosas: las preguntas y las notas permitidas van a los modelos en Bedrock
    para poder contestar, y las medidas de cada llamada van a PostHog si está configurado. A PostHog llegan el
    modelo, los tokens, la latencia, el papel y el identificador y nombre de la organización; nunca el texto. La
    analítica que se ve en pantalla no viene de PostHog: sale de `cm_uso` por la función `cm_analitica_modelos`,
    que respeta la misma política de lectura.
12. **Lo público son solo conteos.** `cm_resumen_publico` es lo único que puede llamar alguien sin sesión y
   regresa números (organizaciones, clientes, usuarios, notas, tareas, tokens por tipo de modelo): ningún nombre
   ni texto.

**Pruebas.** `setup.sh` termina entrando como el usuario del Colegio y como el administrador, cuenta las notas
que ve cada uno y falla si los dos conteos son iguales o si el Colegio alcanza a ver la nota de la Universidad.
`pruebas/punta_a_punta.py` va más lejos: pide tareas reales y luego intenta, con la sesión de un cliente, leer lo
de otro, escribir directo y leer costos; termina en «TODO PASA» o dice cuál comprobación falló. Los números de
esas pruebas están en [COMO-LO-HICIMOS.md](COMO-LO-HICIMOS.md).

## 8. Facturación de tokens

```mermaid
flowchart LR
  Llamada["Una llamada a un modelo en Bedrock"]
  Medida["Bedrock devuelve tokens de entrada y de salida"]
  Uso["Un renglón en cm_uso"]
  Precio["Precio por millón, capturado por el admin en cm_modelos"]
  Costo["Costo en dólares"]
  Margen["Margen de la organización, margen_pct"]
  Cobro["Precio al cliente"]
  Llamada --> Medida --> Uso --> Costo
  Precio --> Costo
  Costo --> Cobro
  Margen --> Cobro
```

De dónde sale cada número:

| Número | De dónde sale | Fuente |
|---|---|---|
| Tokens de entrada y de salida | De lo que Bedrock reporta en cada respuesta (`inputTokens`, `outputTokens`). No se estiman. | `cm_uso`; lo escribe el trabajador |
| Consumo del mes de una organización | Suma de tokens de entrada y salida de sus renglones de `cm_uso` desde el día 1 del mes | Función `cm_consumo_mes` |
| Tope del mes | `presupuesto_tokens_mes` de la organización | `cm_orgs`; lo fija el `admin_empresa` |
| Precio por millón de tokens | Lo captura el `admin_empresa`. **La semilla no trae precios**: nacen vacíos para no inventar nada | `cm_modelos`, función `cm_precio_modelo` |
| Costo | tokens de entrada × precio de entrada ÷ 1,000,000 + tokens de salida × precio de salida ÷ 1,000,000 | Función `cm_facturacion` |
| Precio al cliente | costo × (1 + margen ÷ 100) | Función `cm_facturacion` |

Reglas:

- **Sin precio capturado no hay costo ni cobro**: la cuenta sale vacía, no en cero.
- **El cliente ve su precio final; el costo y el margen solo los ve el `admin_empresa`.**
- La facturación se agrupa por organización y por modelo, del mes en curso.
- Los márgenes de la demo (0 %, 30 % y 40 %) son de ejemplo y están en `supabase/seed.sql`.

## 9. Qué existe hoy y qué está planeado

| Pieza | Estado en el repo | Archivo |
|---|---|---|
| Tablas, RLS, funciones, disparador de registro y Realtime | Existe | `supabase/schema.sql` |
| Datos ficticios de la demo | Existe | `supabase/seed.sql` |
| Instalación, usuarios de demo y prueba de aislamiento | Existe | `setup.sh` |
| Pantalla: tareas en vivo, conocimiento en vivo, tableros en cinco pestañas y administración | Existe | `index.html`, `app.js`, `admin.js`, `styles.css`, `config.js` |
| Trabajador: llama a los modelos, mide tokens y latencia, aplica el tope de 150 tareas por hora | Existe | `worker/worker.py` |
| Registro de medidas en PostHog LLM Analytics | Existe, opcional: sin llave configurada no manda nada | `worker/worker.py`, función `a_posthog` |
| Ocultar datos personales antes de la fila, y los tableros | Existe | `supabase/schema.sql`: `cm_enmascarar`, `cm_proteger_tarea`, `cm_seguridad`, `cm_tableros`, `cm_analitica_modelos` |
| Pruebas por la API: punta a punta y administración | Existe | `pruebas/punta_a_punta.py`, `pruebas/administracion.py` |
| Cómo se deja corriendo el trabajador en el servidor | **No está en el repo**: se arranca a mano | sin dato |
| Todo lo de la sección 10 | **Planeado** | sin dato |

Del diseño original no quedó ninguna pieza sin código. Lo «planeado» es lo que falta para producción.

## 10. Qué falta para producción

Dicho sin adornos: esto es una demo hecha en un Builder Day. Funciona de punta a punta, pero para ponerla frente a
clientes reales faltaría, por lo menos:

**Identidad y acceso**

- **Usuarios de demo con contraseña pública.** Los botones «Entra como» usan cuentas cuya contraseña está en
  `config.js` a propósito. En producción no existen.
- **Registro sin confirmar correo.** `setup.sh` apaga la confirmación para que los invitados entren directo. Con
  eso, quien se registre con un correo invitado se queda con la invitación aunque el correo no sea suyo. En
  producción: confirmación obligatoria y, de preferencia, entrada con la cuenta corporativa y doble factor.
- **Las invitaciones no vencen** ni hay función para cancelarlas.

**Gobierno de datos**

- **Una fuga chica, encontrada y cerrada el mismo día.** La función `cm_consumo_mes` le contestaba a cualquier
  usuario con sesión el total de tokens del mes de cualquier organización, si conocía su identificador. Era solo
  un número, sin texto, pero un cliente no debe saber cuánto consume otro. Se encontró a las 20:00 del 10 de
  diciembre de 2026 con el usuario de demo del Colegio y se cerró a las 20:06 quitando a los usuarios el permiso
  de llamarla directo. Comprobado a las 20:08: ese mismo usuario recibe «permission denied» (403) al pedir el
  consumo de la Universidad y también el propio; las funciones internas y el trabajador la siguen usando.
- **El total de notas es visible.** `cm_total_notas` le dice a cualquier miembro cuántas notas hay en la empresa,
  para el renglón «N notas visibles de M». Sabe cuántas hay, no qué dicen.
- **El trabajador usa la llave de servicio**, que se salta RLS. El aislamiento del conocimiento dentro del
  trabajador depende de su propio código, no de la base. En producción convendría que leyera con la identidad de
  quien pidió la tarea, o por una función que aplique las mismas reglas.
- **El ocultamiento de datos personales es por patrones.** Detecta correos, CURP, tarjetas y teléfonos; no detecta
  nombres ni direcciones. Las notas de conocimiento no pasan por ese filtro y las respuestas de los modelos no se
  revisan antes de mostrarse. Más detalle en [SEGURIDAD.md](SEGURIDAD.md).
- **A PostHog sale el nombre de la organización** junto con las medidas. Con clientes reales habría que mandar solo
  un identificador y firmar con ese proveedor el tratamiento de datos.
- **Bitácora.** Los usuarios no pueden alterarla, pero quien tenga la llave de servicio sí. Para auditoría formal:
  bitácora de solo agregar, con respaldo fuera de la base.
- **Pruebas automáticas en cada cambio.** Hoy la comprobación es `setup.sh` y los dos programas de `pruebas/`,
  corridos a mano. Falta que corran solas con cada cambio y una revisión de seguridad externa.
- **Más de una empresa.** El modelo de datos permite varias empresas raíz, pero solo se ha probado con una, y el
  resumen público cuenta todo junto.
- **Proyecto de Supabase compartido.** Las tablas viven en un proyecto que ya existía, por eso el prefijo `cm_`.
  En producción va en un proyecto propio, con respaldos y un ambiente de pruebas aparte.

**Facturación**

- **Precios vacíos.** Sin precios capturados no hay costo ni cobro.
- **El precio se aplica al consultar, no al momento de la llamada.** Si mañana cambia el precio de un modelo,
  cambia el costo de lo ya consumido. Falta guardar el precio vigente en cada renglón de `cm_uso`.
- **Solo se guardan tokens de entrada y de salida.** Si un modelo reporta otros conceptos, no se registran.
- **Tope aproximado.** El presupuesto se revisa al pedir y al tomar la tarea; una tarea que ya entró, o varias
  pedidas al mismo tiempo, pueden pasarlo por poco. Faltan alertas antes de llegar al tope.
- **Sin cierre de mes.** Hoy es una vista del mes en curso con descarga en CSV. Faltan cierres que ya no cambien,
  moneda, impuestos y conexión con el sistema de cobro.

**Operación**

- **Un solo trabajador**, sin reintentos y sin aviso si se cae.
- **Búsqueda de conocimiento sencilla.** Las notas son textos cortos y se escogen por coincidencia de palabras. Lo
  que sigue es carga de documentos y búsqueda por significado dentro de la misma base.

---

Volver al [README](../README.md) · Cómo se construyó: [COMO-LO-HICIMOS.md](COMO-LO-HICIMOS.md)

## 11. Motor Strands (Rust)

Cada organización tiene un **motor** (`cm_orgs.motor`): `directo` (el de siempre, `worker/worker.py`) o `strands`.
Lo cambia solo el admin de la empresa, con `cm_motor_org(p_org, p_motor)` (deja renglón `motor_cambiado` en
`cm_bitacora`); en la pantalla es el selector «Motor» de cada organización.

**Qué hace.** `worker-rs/` es un segundo trabajador, en Rust, hecho con el SDK `strands` 0.1.0 (vista previa,
solo la función `bedrock`). Toma de la fila SOLO tareas de organizaciones `strands` (PATCH condicionado a
`estado=en_fila`, igual que `worker.py`). En vez del plan fijo de tres llamadas, Claude (el `modelo_orquestador`
de la organización) es un **agente** que decide en cada vuelta qué herramienta usar y cuándo contestar.

**Herramientas que tiene el modelo: dos, y nada más.**
- `buscar_conocimiento(consulta)`: hasta 3 notas por coincidencia de palabras. Las notas se bajan ANTES de crear el
  agente con la misma regla que `worker.py` (alcance «empresa» de su empresa raíz + alcance «org» propias). El
  modelo no puede pedir otra organización: la herramienta no recibe organización.
- `talacha(subtarea)`: un subagente de Strands con el `modelo_talacha` (modelo abierto por Bedrock), **sin
  herramientas**, que recibe las notas permitidas y regresa su texto.

**Lo que el modelo NO tiene:** terminal, archivos, internet (`web_fetch`, búsqueda), MCP ni ejecución de scripts.
Por eso se construyó sobre el SDK y no sobre `strands-harness`: el harness trae de fábrica herramientas de shell,
archivos, web y scripts (Monty, como dependencia fija). Antes de CADA llamada al orquestador, un hook lee las
herramientas registradas; si aparece otra que no sea esas dos, cancela la llamada. La lista queda guardada en cada
paso del orquestador (`plan[].herramientas`) y en `cm_bitacora` (`tarea_lista` / `tarea_rechazada`).

**Cómo se mide.** Hooks del SDK: `BeforeModelCallEvent` abre el paso, `ModelStreamUpdateEvent` lee el `usage`
que manda Bedrock y `AfterModelCallEvent` escribe el renglón en `cm_uso` (`papel`, tokens, `ms`, `en_posthog`).
La talacha toma los tokens de las métricas del subagente. `cm_tareas.plan` lleva la misma forma de pasos que
`worker.py` más `"motor":"strands"`; la lista de tareas muestra la etiqueta «Strands · Rust».

**Topes:** 6 llamadas a modelo por tarea (la talacha se niega si no queda una para la respuesta final), `max_tokens`
500, 60 s por tarea, presupuesto del mes (`cm_consumo_mes`) y 150 tareas por hora, como `worker.py`. Para que quepa en 500
tokens, Claude va con `output_config.effort = low` y gpt-oss con `reasoning_effort = low`; si aun así un modelo llega
al tope, se usa el texto parcial que trae el error del SDK y el paso dice «cortada». Si Claude frena la petición
por su filtro (`ContentFiltered`), la tarea queda `rechazada` con motivo claro.

**Respaldo.** `worker.py` deja las tareas `strands` al de Rust, pero si una lleva más de 20 s `en_fila` la saca él.
El de Rust nunca toma tareas de organizaciones `directo`. Prueba: `python3 pruebas/strands.py`.

**Qué falta.** El SDK está en vista previa (0.x): fijado a `=0.1.0`. Una tarea por Strands gasta más tokens que
una directa (cada vuelta reenvía la conversación y la descripción de las herramientas). Los candados de systemd de
montaje (`ProtectSystem`, `ProtectHome`, `PrivateTmp`) no se aplican en el administrador de usuario de este
servidor (AppArmor bloquea los espacios de nombres sin privilegios); sí aplica `NoNewPrivileges`. Un solo
trabajador de Rust atiende una tarea a la vez.
