# Cómo hicimos Hermes Multiplayer · backed by Supabase

**Un agente, muchos equipos: usuarios, permisos, conocimiento compartido y tokens medidos por cliente.**

Este documento cuenta cómo se construyó el proyecto durante el Supabase Builder Day CDMX, el 10 de diciembre de
2026: quién hizo qué, a qué hora, qué se probó y con qué números. Las horas son reales (hora del centro de México)
y cada cifra dice de qué archivo salió. Cómo está armado por dentro: [ARQUITECTURA.md](ARQUITECTURA.md).

## 1. En una frase

Victor lo dirigió por WhatsApp, su agente repartió el trabajo, y Claude Fable 5.2 escribió el código y lo probó,
con el reloj del evento corriendo y un commit por cada avance que ya funcionaba. Del pedido a la primera página
pública pasaron 14 minutos.

## 2. Quién hizo qué

```mermaid
flowchart TD
  Victor["Victor, dirige desde su celular por WhatsApp"]
  Constanza["Constanza, su agente personal, reparte el trabajo"]
  Codigo["Claude Fable 5.2, escribe y prueba el código"]
  Docs["Claude Fable 5.2, escribe esta documentación"]
  Laptop["Sesión en la laptop de Victor, nombre, entrega y extras"]
  Capturas["Programa que toma capturas del avance"]
  Repo["Repositorio público en GitHub"]
  Base["Supabase, base y usuarios"]
  Servidor["Servidor con el trabajador"]
  Victor -->|"pide y corrige"| Constanza
  Constanza -->|"encargo por escrito"| Codigo
  Constanza -->|"encargo por escrito"| Docs
  Constanza --> Capturas
  Victor -->|"pide en el evento"| Laptop
  Laptop -->|"commits propios"| Repo
  Codigo -->|"commits seguidos"| Repo
  Codigo -->|"instala y prueba"| Base
  Codigo -->|"arranca"| Servidor
  Docs -->|"solo la carpeta docs"| Repo
  Capturas -.->|"fotos de la página y de los commits"| Docs
```

- **Victor Jiménez Gallo**, Experto en procesos comerciales educativos + IA en SuperLeads, estuvo en el evento.
  Decidió qué se construía y corrigió el rumbo sobre la marcha: a las 19:24 cambió quién lo construía, a las 19:30
  el nombre, a las 19:47 pidió sumar la analítica de modelos y a las 19:55 la parte de seguridad. No escribió código. Los commits llevan su nombre porque los agentes trabajan con su cuenta de
  GitHub.
- **Constanza** es el agente personal de Victor: recibe sus mensajes de WhatsApp, convierte cada pedido en un
  encargo por escrito (qué hacer, con qué reglas, para qué hora) y se lo pasa a quien lo ejecuta. Ojo con los
  nombres: Constanza es su asistente; **el producto que se construyó se llama Hermes Multiplayer**.
- **Claude Fable 5.2** (modelo de Anthropic, por Amazon Bedrock) hizo el trabajo de construir: base de datos,
  pantalla, trabajador, instalación y pruebas. Otra sesión del mismo modelo escribió esta documentación, en un
  clon aparte del repositorio y tocando solo la carpeta `docs/`, para no estorbar al que programaba.
- **Una tercera sesión, en la laptop de Victor en el evento**, aplicó el cambio de nombre, renombró el
  repositorio, entregó el proyecto al evento y agregó tres extras: conocimiento en vivo, analítica de modelos y el
  ocultamiento de datos personales con su tablero de seguridad.
- **Un programa de capturas** tomó fotos de la página pública y de la lista de commits más o menos cada minuto. De ahí
  salen las imágenes de este documento y el material del video.

## 3. El pedido

Así lo pidió Victor a las 19:18, textual:

> «lo que quiero es justo hermes multiplayer con modelos de frontera principalmente claude como orquestador y open
> source para la talacha, justo centrarnos en el dashboard y creación de usuarios y permisos governancia de datos.
> con el objetivo de hacerlo multitenant interno y que puedan caber los clientes bajo la empresa igual con su
> propio modelo pero con una base de conocimiento compartida entre toda la empresa, y también los clientes que
> vaya creciendo y tener control de administración para facturación de tokens»

De ese mensaje salió el encargo. Cada frase se volvió una pieza:

| Lo que pidió | En qué quedó |
|---|---|
| Claude como orquestador y modelos abiertos para la talacha | El trabajador: Claude planea y redacta, un modelo abierto resuelve las subtareas |
| Tablero, creación de usuarios y permisos | Una sola pantalla con invitaciones, cuatro roles y secciones de administración |
| Gobierno de datos | RLS en todas las tablas y escritura solo por funciones que validan el rol |
| Multitenant: áreas internas y clientes bajo la empresa, cada uno con su modelo | La tabla `cm_orgs`: empresa, áreas y clientes, con su modelo y su tope |
| Base de conocimiento compartida | Notas de alcance `empresa` que bajan a todos, y notas propias aisladas |
| Control para facturación de tokens | `cm_uso` guarda los tokens de cada llamada; costo y precio con margen |

## 4. Cómo se trabajó

1. **El encargo por escrito manda.** Antes de programar, el pedido se volvió un documento con la arquitectura
   decidida, las tablas, las reglas de permisos, la pantalla, el orden de trabajo y las horas límite. Quien
   programa no adivina.
2. **Probar lo incierto primero.** Antes del primer renglón de código se comprobó con llamadas reales que los
   modelos contestaban (sección 6). Así no se diseñó sobre un modelo que no estuviera disponible.
3. **Orden por riesgo.** Primero la base y sus permisos, luego la pantalla, luego el trabajador, y al final la
   prueba de punta a punta. Si el tiempo se acababa, lo que ya estaba en línea servía solo.
4. **Commits seguidos.** Un commit por cada avance que ya funcionaba, subido de inmediato. La página pública se
   actualiza sola con cada subida.
5. **Trabajo en paralelo sin pisarse.** Código, capturas y documentación corrieron al mismo tiempo. Cada pista
   tenía su carpeta y su archivo de estado, para que otra sesión pudiera retomar si alguna se cortaba.
6. **Nada inventado.** Los datos de la demo son ficticios y están marcados como ejemplo. Los precios de los modelos
   nacen vacíos. Los tokens que se muestran son los que reportó el proveedor.
7. **Los secretos nunca tocan el repo.** El repositorio es público. En él solo vive la llave pública, que no puede
   hacer más de lo que RLS permite.

## 5. Línea de tiempo

Todo pasó el 10 de diciembre de 2026, hora del centro de México. La columna «Fuente» dice de dónde sale cada
hora: `git log` es el historial de este repositorio; el resto son archivos de trabajo de ese día que no se
publican (el encargo, el archivo de estado, el registro del trabajador, el registro de capturas y el archivo de
resultados).

| Hora | Qué pasó | Fuente |
|---|---|---|
| 19:18 | Victor manda el pedido por WhatsApp | Encargo |
| 19:22:14 | Se prueban cinco modelos en Bedrock con llamadas reales; los cinco contestan | Archivo de modelos probados |
| 19:22:36 | Primer commit: repositorio público con el README. Un primer agente de código empieza el esquema | `git log`, encargo |
| 19:24 | Victor cambia quién construye: que lo haga Claude Fable 5.2, directo | Encargo |
| 19:25 | Claude Fable 5.2 arranca: revisa el esquema que ya había, lo da por bueno y le agrega permisos por columna y la facturación | Archivo de estado |
| 19:27:36 | Commit: esquema con RLS, datos ficticios e instalador | `git log` |
| 19:27:47 | El instalador ya corrió contra Supabase y el sitio queda conectado. Primera prueba de aislamiento | `git log`, resultados |
| 19:30 | Victor corrige el nombre: Hermes Multiplayer, backed by Supabase | Encargo |
| 19:31:14 | Commit: la pantalla, con tareas en vivo, conocimiento y administración | `git log` |
| 19:32:25 | La página pública responde por primera vez. Un minuto antes todavía daba «no encontrado» | Registro de capturas |
| 19:33:02 | Commit: el trabajador y la prueba de punta a punta | `git log` |
| 19:33:21 | Primera tarea terminada, del Colegio: 1,225 tokens medidos | Registro del trabajador |
| 19:33:34 | Segunda tarea terminada, de la Universidad, con otro modelo de talacha: 1,175 tokens. Mismo minuto: primera versión de la arquitectura | Registro del trabajador, `git log` |
| 19:39:19 | Commit: el nombre nuevo en la página | `git log` |
| 19:40 | El repositorio se renombra. Commit de las 19:40:02: conocimiento en vivo | Archivo de estado, `git log` |
| 19:45 | El proyecto queda entregado al evento | Archivo de estado |
| 19:49 | Prueba de Realtime con RLS, con dos usuarios escuchando a la vez | Resultados |
| 19:49:51 | Commit: analítica de modelos en vivo y registro en PostHog, pedida por Victor a las 19:47 | `git log`, archivo de estado |
| 19:50:45 | Commit: prueba de las funciones de administración | `git log` |
| 19:52 | Prueba de la analítica desde la pantalla, con una tarea del Colegio | Archivo de estado |
| 19:55 | Quien construyó la base, la pantalla y el trabajador cierra su parte, con resultados por escrito | Resultados |
| 19:56:23 | Commit: datos personales ocultos antes de la fila y tablero de seguridad, pedidos por Victor a las 19:55 | `git log`, archivo de estado |
| 19:57 | Prueba desde la pantalla: un correo y un teléfono escritos en una petición salen ocultos | Archivo de estado |
| 19:58 | Esta documentación queda completa en el repositorio | `git log` |
| 20:00:48 | Commit: tableros en cinco pestañas, para decisiones, operación, administración, desarrollo y ciberseguridad | `git log` |

Del pedido a la primera página pública pasaron 14 minutos; a la primera tarea con tokens medidos, 15; al cierre
con pruebas, 37. A las 19:55 el repositorio llevaba 17 commits (`git log`).

## 6. Qué se probó y con qué números

Las cifras de esta sección salen del archivo de resultados que escribió quien construyó, al terminar sus pruebas;
las dos últimas filas, del archivo de estado. Las pruebas se corrieron contra el proyecto real de Supabase, no
contra una simulación.

| Prueba | Resultado |
|---|---|
| Aislamiento al instalar, `setup.sh` | El usuario del Colegio ve 3 notas; el administrador ve 5; el Colegio no ve la nota de la Universidad |
| Punta a punta, `pruebas/punta_a_punta.py` | 23 de 23 comprobaciones pasan. Se corrió 4 veces |
| Tarea del Colegio | Lista en 13 segundos, 4 pasos. 863 tokens de Claude Fable 5.2 y 345 de DeepSeek V3.2 |
| Tarea de la Universidad | Lista en 11 segundos, 4 pasos. 730 tokens de Claude Fable 5.2 y 364 de Qwen3 Next 80B. Modelo de talacha distinto al del Colegio |
| Un cliente contra otro | El Colegio ve 0 notas, 0 tareas y 0 renglones de consumo de la Universidad, ni pidiendo la tarea por su identificador. Tampoco puede pedir tareas a nombre de la Universidad |
| Escritura directa | Nadie puede escribir directo en `cm_uso` ni en `cm_tareas`: la base lo rechaza |
| Costos | Un cliente no puede leer el margen ni el costo por modelo: la base lo rechaza |
| Lector | Lee 5 notas, pero `cm_pedir` lo rechaza con «Sin permiso para pedir tareas en esta organización» |
| Sin sesión y sin invitación | Sin sesión no se lee conocimiento y el resumen público trae solo conteos. Quien se registra sin invitación ve 0 renglones de todo |
| Administración, `pruebas/administracion.py` | 22 de 22 pasan: invitación, registro y membresía; cambio de rol; desactivar a un usuario, que pasa de ver 4 notas a ver 0; precios, facturación, configuración y alta de cliente; y 7 cosas que el administrador de un cliente no puede hacer |
| Realtime con RLS | Durante una tarea del Colegio, su usuario recibió 12 avisos en vivo, 9 de tareas y 3 de consumo. El usuario de la Universidad, escuchando al mismo tiempo, recibió 0 |
| Pantalla sin navegador | Con el código real de la pantalla sobre un navegador simulado: el administrador ve 7 notas de 7 y los costos; el Colegio ve 4 de 7 y no ve costos; la Universidad ve 5 de 7 y no ve administración; 0 errores |
| Página pública | Los cinco archivos del sitio responden bien y son idénticos al último commit |
| Contadores públicos a las 19:54 | 5 organizaciones, 2 clientes, 5 usuarios, 7 notas, 13 tareas, todas terminadas; 10,997 tokens de modelos de frontera y 4,937 de modelos abiertos |
| Analítica de modelos, 19:52 | Una tarea pedida desde la pantalla como Colegio subió la tabla de 27 a 32 llamadas, y de 8 a 13 las registradas también en PostHog |
| Datos personales, 19:57 | Un correo y un teléfono escritos en una petición del Colegio salieron como «[correo oculto]» y «[teléfono oculto]»; en la base no quedó el dato original |

Antes de construir se probaron los cinco modelos del catálogo con una llamada real cada uno; los cinco
contestaron en entre 0.4 y 2.5 segundos (archivo de modelos probados, 19:22).

Precio y costo en dólares: **sin dato**. Nadie capturó precios, así que la facturación de la demo muestra tokens,
no dinero.

## 7. Capturas del avance

Las tomó el programa de capturas, sin sesión iniciada: por eso solo se ven conteos.

**19:32. Primera versión pública.** La base ya está conectada: 5 organizaciones, 5 usuarios, 5 notas. Todavía
ninguna tarea. Imagen recortada: el encabezado traía el nombre de trabajo anterior.

![Contadores públicos a las 19:32, con tareas y tokens en cero](avance/01-primera-version-1932.png)

**19:34. Primeros tokens medidos.** Dos tareas terminadas: 1,636 tokens de modelos de frontera y 764 de modelos
abiertos. Son los mismos 2,400 que suman las dos primeras tareas en el registro del trabajador.

![Contadores públicos a las 19:34, con dos tareas y sus tokens](avance/02-tokens-medidos-1934.png)

**19:54. Con el nombre final.** Hermes Multiplayer, backed by Supabase: 13 tareas terminadas y 7 notas. La imagen
marca 11,476 tokens de modelos de frontera, 479 más que la tabla de arriba: entre una lectura y otra se registró
una llamada más a Claude, de 168 tokens de entrada y 311 de salida (registro del trabajador, 19:54:14).

![Página pública a las 19:54 con el nombre final](avance/03-nombre-final-1954.png)

**19:55. El historial.** Los commits de la última media hora. GitHub pone la fecha en horario universal, por eso
dice 11 de diciembre. Las equis rojas no son errores del código: son publicaciones de la página que se cancelaron
solas porque llegó un commit más nuevo.

![Lista de commits del repositorio a las 19:55](avance/04-commits-1955.png)

## 8. Lo que no salió perfecto

- **El nombre cambió a media construcción.** Quien programaba se enteró por el archivo de estado, no de primera
  mano, cuando el cambio ya estaba aplicado. Funcionó porque todos leían el mismo archivo antes de cada paso.
- **Cinco minutos sin fotos útiles.** Al renombrar el repositorio, el programa de capturas siguió apuntando a la
  dirección vieja: de las 19:41 a las 19:45 fotografió una página de «no encontrado» (registro de capturas).
- **Varias manos en el mismo repositorio.** Tres sesiones subieron cambios casi al mismo tiempo. No hubo choques
  porque cada una tocaba archivos distintos y jalaba lo último antes de subir.
- **No se probó en un navegador real por quien construyó.** Sus pruebas fueron por la API y con un navegador
  simulado; no vio estilos, ni el aspecto en celular, ni la descarga del CSV. La revisión en navegador la hizo otra
  sesión a las 19:34, con el usuario del Colegio (archivo de la entrega).
- **Los extras se probaron a mano.** La analítica y el ocultamiento de datos personales se probaron desde la
  pantalla, una vez cada uno. Del conocimiento en vivo no hay prueba registrada. Ninguno de los tres está en los
  programas de prueba.
- **Dos candados escritos pero no disparados:** el tope de tareas por hora (150 desde las 20:27) y el rechazo por presupuesto agotado.
- **El trabajador no revive solo.** Quedó corriendo en el servidor, pero si la máquina se reinicia hay que
  arrancarlo otra vez.
- **La demo se puede desordenar.** Como la contraseña de demo es pública, cualquier visitante entra como
  administrador y puede cambiar topes o desactivar usuarios de demo.

Lo que falta para llevarlo a producción está en [ARQUITECTURA.md](ARQUITECTURA.md), sección 10.

---

Volver al [README](../README.md) · Cómo está armado: [ARQUITECTURA.md](ARQUITECTURA.md)
