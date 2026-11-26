# RutaSagrada — Recorridos virtuales de Chichén Itzá

Sistemas Distribuidos (LIS-4052), Actividad 7. Plataforma web para gestionar recorridos
virtuales de Chichén Itzá, desplegada en **Cloudflare Workers** con **Cloudflare D1**.

## Arquitectura (tres capas)

```
Navegador ──► Presentación   public/  HTML + CSS + jQuery ($.ajax)
              │               Workers Static Assets: se sirve sin ejecutar el Worker
              ▼  /api/*  (JSON, cookie de sesión HttpOnly)
              Lógica         src/  un solo Worker (Hono)
              │               rutas → servicios → modelo de dominio → repositorios
              ▼  binding DB
              Datos          Cloudflare D1 (SQLite)  migrations/
```

| Capa | Carpeta | Responsabilidades |
|---|---|---|
| Presentación | `public/` | Formularios de acceso y registro, catálogo, inscripción. Valida en el cliente y muestra los errores de la API junto a cada campo. |
| Lógica | `src/routes`, `src/services`, `src/model` | Autenticación (JWT), control de acceso por rol, reglas de negocio de inscripción y restricciones de integridad del modelo UML. |
| Datos | `src/repo`, `migrations/` | Persistencia. Restricciones `CHECK`, `UNIQUE` y `FOREIGN KEY` como segunda línea de defensa. Inserción atómica con control de cupo. |

### Operaciones distribuidas

- **Sesiones sin estado (JWT HS256).** El token va firmado en una cookie `HttpOnly; Secure; SameSite=Lax`. Cualquier instancia del Worker, en cualquier ubicación de la red de Cloudflare, lo valida sin consultar a la base ni coordinarse con otros nodos (transparencia de ubicación).
  - El costo es que no se puede revocar antes de expirar (8 h, o 30 días con «Recordar mi sesión»). Por eso las operaciones de escritura recargan la cuenta desde D1, y una cuenta dada de baja deja de operar aunque su token siga vigente.
- **Cupo con consistencia fuerte.** Dos personas pueden pedir el último lugar al mismo tiempo. `Tour.inscribir()` valida con un conteo leído antes, así que ambas pasarían esa validación. La escritura repite la condición dentro de una sola sentencia `INSERT … SELECT … WHERE (inscritos < capacidad)`.
  - D1 serializa las escrituras en su primaria, de modo que sólo gana una petición. Hay una prueba que lanza 6 inscripciones simultáneas a un tour de capacidad 2 y verifica exactamente 2 éxitos.
- **Avance por la ruta con concurrencia optimista.** El botón «Ir a la siguiente parada» envía la parada que muestra la pantalla. El servidor sólo avanza si coincide con la guardada (`UPDATE … WHERE parada_actual IS ?`), y la ubicación del avatar se actualiza en el mismo lote atómico, condicionada a su `version_estado`.
  - Un doble clic, o dos pestañas, no se saltan paradas: la segunda petición recibe 409 y la pantalla recarga la posición real.
  - Al moverse, el avatar pasa por `ZonaGeografica.permiteAcceso()`: rol, nivel mínimo, cupo y zonas que exigen guía.
- **Consistencia eventual (siguiente etapa).** El estado de los avatares (conexión, zona) ya trae `versionEstado` en el esquema, para replicarse con consistencia eventual entre los nodos (`nodo_servidor`).

## Modelo de objetos (`src/model/`)

Cada clase del diagrama UML se implementó como clase de JavaScript:

- **Visibilidad.** Los atributos `-privados` del diagrama son campos `#privados` de JavaScript. Se leen con getters y se modifican sólo mediante operaciones que validan.
- **Asociaciones.** Se guardan en propiedades privadas y se manipulan con métodos que mantienen la consistencia en ambos extremos:
  - `GuiaDeTurista.agregarTour()` ⇄ `Tour.asignarGuia()`
  - `Tour.inscribir()` vincula la `Inscripcion` con el `Avatar` y con el `Tour`.
  - El `Avatar` se compone 1–1 con su `Participante`.
- **Restricciones de integridad.** Dominios cerrados (enumeraciones congeladas), llaves primarias UUID, no nulos, rangos, formato de correo y zona horaria, y unicidad de correo. Las violaciones lanzan `ValidationError` (422) o `ConflictError` (409) con un código estable y el campo afectado.
- **Herencia.** `GuiaDeTurista extends Participante` (en D1, una sola tabla con discriminador `tipo`).

## Desarrollo local

Requisitos: Node 22 o superior.

```sh
npm install
cp .dev.vars.example .dev.vars        # y pon un JWT_SECRET aleatorio de 32+ caracteres
npm run db:migrate:local               # crea el esquema y carga los datos de ejemplo
npm run dev                            # http://localhost:8787
npm test                               # pruebas de modelo e integración (Vitest + workerd)
```

> `.npmrc` activa `legacy-peer-deps`: npm 10 falla al resolver las dependencias opcionales de Vitest 4.

### Cuentas de ejemplo (contraseña `RutaSagrada2026`)

| Correo | Tipo |
|---|---|
| `sofia.ramirez@rutasagrada.mx` | Guía (principal) |
| `ana.torres@rutasagrada.mx` | Guía |
| `diego.morales@rutasagrada.mx` | Guía |
| `alex.morgan@ejemplo.com` | Participante |

El autorregistro crea únicamente cuentas de participante.

## API

| Método y ruta | Sesión | Descripción |
|---|---|---|
| `POST /api/auth/register` | — | `{nombre, apellido, correo, password, idioma?, zonaHoraria?}`. Crea la cuenta y su avatar e inicia sesión. |
| `POST /api/auth/login` | — | `{correo, password, perfil: 'participante'\|'guia', recordar?}` |
| `POST /api/auth/logout` | — | Borra la cookie de sesión. |
| `GET /api/auth/me` | sí | Cuenta autenticada. |
| `GET /api/tours?categoria=&q=` | opcional | Catálogo de tours no concluidos. Con sesión, indica `inscrito`. |
| `GET /api/tours/:id` | — | Detalle con la ruta de paradas. |
| `POST /api/tours/:id/inscripciones` | sí | `{idioma: 'es'\|'en', modalidad: 'CON_GUIA'\|'SIN_GUIA', recordatorioActivo?}` |
| `GET /api/me/inscripciones` | sí | Inscripciones del usuario. |
| `GET /api/me/recorrido` | sí | Ruta del tour en vivo del usuario (o `null`): paradas, parada actual, progreso y siguiente parada. |
| `POST /api/tours/:id/recorrido/siguiente` | sí | `{paradaActual}` (la parada que muestra el cliente). Avanza a la siguiente parada (botón «Ir a la siguiente parada»). |

Los errores tienen la forma `{ "error": { "code", "message", "field?" } }`. La API sólo acepta cuerpos
`application/json` y rechaza peticiones de formulario desde otros orígenes (CSRF).

## Despliegue

```sh
npx wrangler d1 create chichen-itza-db         # agrega el database_id que devuelve a wrangler.jsonc
npm run db:migrate:remote
npx wrangler secret put JWT_SECRET
npm run deploy
```

## Alcance actual

Implementado: registro, inicio y cierre de sesión, catálogo con filtros, inscripción a tours,
reservas en la pantalla de inicio y avance por las paradas de la ruta durante un tour en vivo.

`Inscripcion.paradaActual` (migración `0003`) no está en el diagrama UML original: guarda el `orden`
de la parada actual, y de él se deriva `progresoPorcentaje`.

Pendiente: administración del guía (tours, zonas, participantes), cancelación de
inscripciones, edición de perfil, recorrido en vivo y replicación entre nodos, mensajes, hallazgos,
constancias y valoraciones. Las tablas ya existen en el esquema.
