# RutaSagrada — Recorridos virtuales de Chichén Itzá

Sistemas Distribuidos (LIS-4052), Actividad 7. Plataforma web para gestionar recorridos
virtuales de Chichén Itzá, desplegada en **Cloudflare Workers** con **Cloudflare D1**.

## Arquitectura (tres tercios / tres capas)

```
Navegador ──► Presentación   public/  HTML + CSS + jQuery ($.ajax + polling cada 15 s)
              │               Workers Static Assets: se sirve sin ejecutar el Worker
              ▼  /api/*  (JSON, cookie de sesión HttpOnly)
              Lógica         src/  un solo Worker (Hono)
              │               rutas → servicios → modelo de dominio → repositorios
              ▼  binding DB
              Datos          Cloudflare D1 (SQLite)  migrations/
```

### Responsabilidades por tercio

| Tercio | Carpeta | Gestión de usuarios | Gestión de avatares | Gestión de zonas geográficas |
|---|---|---|---|---|
| **Presentación** | `public/` | Formularios de registro, inicio de sesión, edición de perfil personal y CRUD de participantes en el panel del guía. Valida en el cliente y muestra errores por campo. | Selector de color de avatar, asignación de rol (`EXPLORADOR`, `FOTOGRAFO`, `GUIA_ASISTENTE`, `GUIA_PRINCIPAL`), seguimiento de estado de conexión y chat/hallazgos en vivo con `$.ajax`. | Visualización de la ruta de paradas, ocupación en tiempo real y formularios de alta y configuración de permisos/estado por zona. |
| **Lógica** | `src/routes`, `src/services`, `src/model`, `src/middleware`, `src/security` | Hash `PBKDF2-SHA256`, sesiones JWT (`HS256`), control de acceso por rol (`requireTipo('GUIA')`), reglas de `Participante` y `GuiaDeTurista` (alta, modificación, baja lógica). | Composición 1–1 con `Participante`, transiciones de conexión (`EN_LINEA`, `EN_RECORRIDO`, `DESCONECTADO`), cambio de rol restringido a `GUIA_PRINCIPAL`, replicación de estado (`versionEstado`) en `NodoServidor`. | Evaluación de reglas de acceso en `ZonaGeografica.permiteAcceso()` (estado, cupo, nivel mínimo, rol/guía), registro de hallazgos (`registrarHallazgo()`) y validación atómica en `configurar()`. |
| **Datos** | `src/repo`, `migrations/` | Persistencia en `participante` con `UNIQUE` (correo insensible a mayúsculas), `CHECK` de discriminador `PARTICIPANTE`/`GUIA` y baja lógica atómica. | Persistencia en `avatar`, `inscripcion`, `mensaje`, `hallazgo` y `nodo_servidor`/`nodo_colabora` con `FOREIGN KEY`, `version_estado` e inserciones condicionales atómicas. | Persistencia en `zona_geografica` y `parada_ruta` con restricciones `CHECK` (`capacidad_max > 0`, dominios de acceso y estado), `UNIQUE (nombre)` y cálculo de ocupación actual. |

### Operaciones distribuidas

- **Sesiones sin estado (JWT HS256).** El token va firmado en una cookie `HttpOnly; Secure; SameSite=Lax`. Cualquier instancia del Worker, en cualquier ubicación de la red de Cloudflare, lo valida sin consultar a la base ni coordinarse con otros nodos (transparencia de ubicación).
  - El costo es que no se puede revocar antes de expirar (8 h, o 30 días con «Recordar mi sesión»). Por eso las operaciones autenticadas recargan la cuenta desde D1, y una cuenta dada de baja deja de operar aunque su token siga vigente.
- **Estado de conexión y replicación entre nodos (`NodoServidor`).** Al iniciar o cerrar sesión se actualiza `estado_conexion` del avatar (`EN_LINEA` / `DESCONECTADO`) incrementando `versionEstado`. El modelo `NodoServidor` implementa la asociación reflexiva `colabora` (`nodo_colabora`) y las operaciones `gestionarConexion()`, `replicarEstado()` y `sincronizarNodos()` con convergencia monótona por `versionEstado` (consistencia eventual: una réplica antigua nunca sobrescribe una más reciente, y los nodos `FUERA_DE_SERVICIO` convergen al recuperarse).
- **Cupo con consistencia fuerte.** Dos personas pueden pedir el último lugar al mismo tiempo. `Tour.inscribir()` valida con un conteo leído antes, así que ambas pasarían esa validación. La escritura repite la condición dentro de una sola sentencia `INSERT … SELECT … WHERE (inscritos < capacidad)`.
  - D1 serializa las escrituras en su primaria, de modo que sólo gana una petición. Hay una prueba que lanza 6 inscripciones simultáneas a un tour de capacidad 2 y verifica exactamente 2 éxitos.
- **Avance por la ruta con concurrencia optimista.** El botón «Ir a la siguiente parada» envía la parada que muestra la pantalla. El servidor sólo avanza si coincide con la guardada (`UPDATE … WHERE parada_actual IS ?`), y la ubicación del avatar se actualiza en el mismo lote atómico, condicionada a su `version_estado`.
  - Un doble clic, o dos pestañas, no se saltan paradas: la segunda petición recibe `409` y la pantalla recarga la posición real.
  - Al moverse, el avatar pasa por `ZonaGeografica.permiteAcceso()`: rol, nivel mínimo, cupo y zonas que exigen guía.
- **Actualización en tiempo real en el cliente.** Tanto el panel del guía como el portal del participante ejecutan consultas periódicas `$.ajax` cada 15 segundos sobre la vista activa (resumen, participantes, zonas, tours, red de servidores, recorrido en vivo y chat del grupo), pausándose automáticamente cuando la pestaña está oculta o hay un modal abierto.

## Modelo de objetos (`src/model/`)

Todas las entidades y enumeraciones del diagrama UML están implementadas como clases de JavaScript:

- **Clases de dominio:** `Participante`, `GuiaDeTurista` (`extends Participante`), `Avatar`, `Tour`, `ParadaRuta`, `ZonaGeografica`, `Inscripcion`, `NodoServidor`, `Mensaje`, `Constancia`, `Hallazgo`, `Valoracion` y `EstadisticaRecorrido`.
- **Visibilidad.** Los atributos `-privados` del diagrama son campos `#privados` de JavaScript. Se exponen sólo mediante getters (con copias defensivas para colecciones y fechas) y se modifican únicamente mediante métodos validados.
- **Asociaciones privadas bidireccionales.**
  - `Participante` ⇄ `Avatar` (composición 1–1 `posee`).
  - `GuiaDeTurista.agregarTour()` ⇄ `Tour.asignarGuia()` (`dirige` 0..1 — \*).
  - `NodoServidor.agregarPar()` (asociación reflexiva simétrica `colabora` con prohibición de autocolaboración), `alojarTour()` ⇄ `Tour.asignarNodo()` (`aloja`) y `registrarAvatar()` ⇄ `Avatar.asignarNodo()` (`sincroniza`).
  - `Tour.inscribir()` vincula `Inscripcion` con `Avatar` y `Tour` (`participa en`).
  - `Mensaje.enviar()` vincula `Avatar` (`envía`) y `Tour` (`contiene`).
  - `ZonaGeografica.registrarHallazgo()` vincula `Hallazgo` con `Inscripcion` (`obtiene`) y `ZonaGeografica` (`se descubre en`), y actualiza puntos/nivel.
  - `Constancia.generarPara()` vincula `Constancia` con `Inscripcion` (`genera` 1 — 0..1) sólo cuando el recorrido está completo.
  - `Valoracion.emitir()` vincula `Participante` (`emite`) y `Tour` (`recibe`).
- **Restricciones de integridad.** Dominios cerrados en `enums.js` (`Object.freeze`), llaves primarias UUID o enteras con asignación única, no nulos, rangos (`puntuacion` 1..5, `cargaPorcentaje` 0..100, `capacidadMax >= ocupacionActual`), formato de correo, color `#RRGGBB` y zona horaria IANA. Las violaciones lanzan `ValidationError` (422), `ConflictError` (409) o `ForbiddenError` (403).

## Desarrollo local

Requisitos: Node 22 o superior.

```sh
npm install
cp .dev.vars.example .dev.vars        # y pon un JWT_SECRET aleatorio de 32+ caracteres
npm run db:migrate:local               # crea el esquema y la red de nodos
npm run db:seed:local                  # carga zonas, tours y cuentas de ejemplo (sólo local)
npm run dev                            # http://localhost:8787
npm test                               # 61 pruebas de modelo e integración (Vitest + workerd)
```

> `.npmrc` activa `legacy-peer-deps`: npm 10 falla al resolver las dependencias opcionales de Vitest 4.

### Cuentas de ejemplo (contraseña `RutaSagrada2026`)

Las crea `seed/datos-ejemplo.sql`, que no es una migración para que nunca llegue a la base remota:
su contraseña es pública. No lo ejecutes con `--remote`.

| Correo | Tipo |
|---|---|
| `sofia.ramirez@rutasagrada.mx` | Guía (principal) |
| `ana.torres@rutasagrada.mx` | Guía |
| `diego.morales@rutasagrada.mx` | Guía |
| `alex.morgan@ejemplo.com` | Participante |

El autorregistro crea únicamente cuentas de participante; las cuentas de guía se gestionan desde el panel administrativo por un guía principal, que asigna a cada cuenta nueva una contraseña inicial (no hay contraseña por defecto).

## API

### Autenticación, perfil y experiencia del participante

| Método y ruta | Sesión | Descripción |
|---|---|---|
| `POST /api/auth/register` | — | `{nombre, apellido, correo, password, idioma?, zonaHoraria?}`. Crea la cuenta y su avatar e inicia sesión. |
| `POST /api/auth/login` | — | `{correo, password, perfil: 'participante'\|'guia', recordar?}`. Marca al avatar `EN_LINEA`. |
| `POST /api/auth/logout` | opcional | Marca al avatar `DESCONECTADO` y borra la cookie de sesión. |
| `GET /api/auth/me` | sí | Cuenta autenticada. |
| `PATCH /api/auth/me` | sí | Actualiza perfil, preferencias de accesibilidad y color del avatar (`colorHex`). |
| `GET /api/tours?categoria=&q=` | opcional | Catálogo de tours no concluidos. Con sesión, indica `inscrito`. |
| `GET /api/tours/:id` | — | Detalle con la ruta de paradas. |
| `POST /api/tours/:id/inscripciones` | sí | `{idioma: 'es'\|'en', modalidad: 'CON_GUIA'\|'SIN_GUIA', recordatorioActivo?}`. |
| `GET /api/me/inscripciones` | sí | Inscripciones del usuario (próximas, en vivo y completadas). |
| `GET /api/me/recorrido` | sí | Ruta del tour en vivo del usuario (o `null`): paradas, parada actual, progreso y siguiente parada. |
| `POST /api/tours/:id/recorrido/siguiente` | sí | `{paradaActual}`. Avanza a la siguiente parada con control de concurrencia optimista. |
| `GET /api/tours/:id/mensajes` | sí | Lista los mensajes recientes del chat del tour. |
| `POST /api/tours/:id/mensajes` | sí | `{contenido}`. Envía un mensaje dentro del tour. |
| `POST /api/tours/:id/hallazgos` | sí | `{puntosOtorgados?}`. Registra un hallazgo en la parada actual y suma puntos/nivel. |
| `POST /api/tours/:id/valoracion` | sí | `{puntuacion: 1..5}`. Emite una valoración única por participante y tour. |
| `GET /api/me/estadisticas` | sí | Estadísticas agregadas del participante (`toursCompletados`, `horasExploradas`, `totalHallazgos`, `valoracionPromedio`). |

### Panel administrativo del guía (`/api/admin/*` — requiere sesión `GUIA`)

| Método y ruta | Descripción |
|---|---|
| `GET /api/admin/resumen` | KPIs operativos en tiempo real, tour en vivo, estado de la red y guía destacado. |
| `GET /api/admin/participantes?q=&rol=` | Lista participantes activos con rol de avatar, zona actual y estado de conexión. |
| `POST /api/admin/participantes` | Da de alta un participante/guía y su avatar con rol, zona inicial y `password` inicial (obligatoria, 8–128 caracteres). |
| `PATCH /api/admin/participantes/:id` | Modifica datos personales, rol del avatar (RBAC) y/o zona actual. |
| `DELETE /api/admin/participantes/:id` | Baja lógica de la cuenta y desconexión de su avatar (impide auto-baja). |
| `GET /api/admin/zonas` | Lista todas las zonas geográficas con su ocupación actual de avatares. |
| `POST /api/admin/zonas` | Crea una nueva zona geográfica con nombre único y reglas de acceso. |
| `PATCH /api/admin/zonas/:id` | Configura nombre, capacidad máxima, nivel mínimo, acceso mínimo y estado. |
| `GET /api/admin/tours` | Lista todos los tours (en vivo, próximos y completados). |
| `POST /api/admin/tours` | Crea un tour con su ruta de paradas, guía asignado y nodo servidor. |
| `PATCH /api/admin/tours/:id` | Supervisa el tour y actualiza su estado (`PROXIMO`, `EN_VIVO`, `COMPLETADO`). |
| `GET /api/admin/nodos` | Consulta la red de nodos (`NodoServidor` + pares `nodo_colabora`) y sus métricas. |
| `POST /api/admin/nodos/:id/sincronizar` | Ejecuta `NodoServidor.sincronizarNodos()` sobre el nodo indicado. |

Los errores tienen la forma `{ "error": { "code", "message", "field?" } }`. La API sólo acepta cuerpos
`application/json` y rechaza peticiones de formulario desde otros orígenes (CSRF).

## Despliegue

```sh
npx wrangler d1 create chichen-itza-db         # agrega el database_id que devuelve a wrangler.jsonc
npm run db:migrate:remote
npx wrangler secret put JWT_SECRET
npm run deploy
```

La base remota empieza sin cuentas. Para crear el primer guía principal, regístrate en el sitio
y promueve esa cuenta (los demás guías se dan de alta después desde el panel administrativo):

```sh
npx wrangler d1 execute chichen-itza-db --remote --command "
  UPDATE participante SET tipo = 'GUIA', especialidad = 'Guía principal', tours_realizados = 0
    WHERE correo = 'tu-correo@ejemplo.com';
  UPDATE avatar SET rol = 'GUIA_PRINCIPAL'
    WHERE id_participante = (SELECT id_participante FROM participante WHERE correo = 'tu-correo@ejemplo.com');"
```

## Alcance actual

Implementado y probado (61 pruebas en Vitest: 33 unitarias de dominio y 28 de integración API/D1):

- Modelo de objetos UML completo en `src/model/` (`Participante`, `GuiaDeTurista`, `Avatar`, `Tour`, `ParadaRuta`, `ZonaGeografica`, `Inscripcion`, `NodoServidor`, `Mensaje`, `Constancia`, `Hallazgo`, `Valoracion`, `EstadisticaRecorrido`).
- Portal del participante: registro, inicio y cierre de sesión, edición de perfil/avatar, catálogo con filtros, inscripción atómica, reservas, recorrido en vivo con avance optimista, chat de grupo, registro de hallazgos, historial, estadísticas y valoraciones.
- Panel administrativo del guía: resumen de operaciones, gestión de participantes y roles de avatar, configuración de zonas geográficas, creación/supervisión de tours y monitoreo/sincronización de la red de servidores.
- `Inscripcion.paradaActual` (migración `0003`) es una extensión documentada sobre el diagrama UML original para hacer explícito el avance por la ruta y derivar `progresoPorcentaje`.
