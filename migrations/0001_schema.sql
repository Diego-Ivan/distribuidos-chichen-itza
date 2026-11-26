-- RutaSagrada: esquema relacional derivado del diagrama UML (Actividad 6).
-- Las restricciones de integridad (dominios, llaves, nulos, unicidad) se aplican
-- aquí y también en el modelo de objetos de JavaScript (src/model/).

-- D1 aplica las llaves foráneas por defecto.

-- NodoServidor: servidores distribuidos geográficamente.
CREATE TABLE nodo_servidor (
  id_nodo            TEXT PRIMARY KEY,
  region             TEXT NOT NULL,
  latencia_ms        INTEGER NOT NULL DEFAULT 0 CHECK (latencia_ms >= 0),
  carga_porcentaje   INTEGER NOT NULL DEFAULT 0 CHECK (carga_porcentaje BETWEEN 0 AND 100),
  estado             TEXT NOT NULL DEFAULT 'OPERATIVO'
                     CHECK (estado IN ('OPERATIVO', 'CARGA_ALTA', 'FUERA_DE_SERVICIO'))
);

-- Asociación reflexiva NodoServidor "colabora" NodoServidor (1..* — 1..*).
CREATE TABLE nodo_colabora (
  id_nodo            TEXT NOT NULL REFERENCES nodo_servidor (id_nodo) ON DELETE CASCADE,
  id_nodo_par        TEXT NOT NULL REFERENCES nodo_servidor (id_nodo) ON DELETE CASCADE,
  PRIMARY KEY (id_nodo, id_nodo_par),
  CHECK (id_nodo <> id_nodo_par)
);

-- Participante y su especialización GuiaDeTurista (herencia en una sola tabla).
CREATE TABLE participante (
  id_participante        TEXT PRIMARY KEY,                     -- UUID
  tipo                   TEXT NOT NULL DEFAULT 'PARTICIPANTE'
                         CHECK (tipo IN ('PARTICIPANTE', 'GUIA')),
  nombre                 TEXT NOT NULL CHECK (length(trim(nombre)) > 0),
  apellido               TEXT NOT NULL CHECK (length(trim(apellido)) > 0),
  correo                 TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (correo LIKE '%_@_%._%'),
  idioma                 TEXT NOT NULL DEFAULT 'es' CHECK (idioma IN ('es', 'en')),
  zona_horaria           TEXT NOT NULL DEFAULT 'America/Mexico_City',
  nivel                  INTEGER NOT NULL DEFAULT 1 CHECK (nivel >= 1),
  puntos                 INTEGER NOT NULL DEFAULT 0 CHECK (puntos >= 0),
  subtitulos_activos     INTEGER NOT NULL DEFAULT 0 CHECK (subtitulos_activos IN (0, 1)),
  descripcion_imagenes   INTEGER NOT NULL DEFAULT 0 CHECK (descripcion_imagenes IN (0, 1)),
  version                INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  activo                 INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1)),   -- darDeBaja()
  -- Atributos exclusivos de GuiaDeTurista
  especialidad           TEXT,
  tours_realizados       INTEGER CHECK (tours_realizados IS NULL OR tours_realizados >= 0),
  -- Agregados para autenticación (no forman parte del modelo UML)
  password_hash          TEXT NOT NULL,
  creado_en              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (tipo = 'GUIA' OR (especialidad IS NULL AND tours_realizados IS NULL))
);

-- ZonaGeografica: áreas del sitio arqueológico con reglas de acceso.
CREATE TABLE zona_geografica (
  id_zona            INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre             TEXT NOT NULL UNIQUE CHECK (length(trim(nombre)) > 0),
  acceso_minimo      TEXT NOT NULL DEFAULT 'TODOS'
                     CHECK (acceso_minimo IN ('TODOS', 'CON_GUIA', 'SOLO_GUIAS')),
  nivel_minimo       INTEGER NOT NULL DEFAULT 0 CHECK (nivel_minimo >= 0),
  capacidad_max      INTEGER NOT NULL CHECK (capacidad_max > 0),
  estado             TEXT NOT NULL DEFAULT 'DISPONIBLE'
                     CHECK (estado IN ('DISPONIBLE', 'MANTENIMIENTO', 'ACCESO_RESTRINGIDO'))
);

-- Avatar: composición 1–1 con Participante ("posee").
CREATE TABLE avatar (
  id_avatar          TEXT PRIMARY KEY,                         -- UUID
  id_participante    TEXT NOT NULL UNIQUE
                     REFERENCES participante (id_participante) ON DELETE CASCADE,
  iniciales          TEXT NOT NULL CHECK (length(iniciales) BETWEEN 1 AND 3),
  color_hex          TEXT NOT NULL CHECK (length(color_hex) = 7 AND substr(color_hex, 1, 1) = '#'
                                          AND NOT upper(substr(color_hex, 2)) GLOB '*[^0-9A-F]*'),
  rol                TEXT NOT NULL DEFAULT 'EXPLORADOR'
                     CHECK (rol IN ('EXPLORADOR', 'FOTOGRAFO', 'GUIA_ASISTENTE', 'GUIA_PRINCIPAL')),
  estado_conexion    TEXT NOT NULL DEFAULT 'DESCONECTADO'
                     CHECK (estado_conexion IN ('EN_LINEA', 'EN_RECORRIDO', 'DESCONECTADO')),
  version_estado     INTEGER NOT NULL DEFAULT 0 CHECK (version_estado >= 0),
  id_zona            INTEGER REFERENCES zona_geografica (id_zona) ON DELETE SET NULL,  -- "ubicado en" 0..1
  id_nodo            TEXT REFERENCES nodo_servidor (id_nodo) ON DELETE SET NULL        -- "sincroniza"
);

-- Tour: recorrido virtual, dirigido opcionalmente por un guía y alojado en un nodo.
CREATE TABLE tour (
  id_tour            TEXT PRIMARY KEY,                         -- UUID
  codigo             TEXT NOT NULL UNIQUE,
  titulo             TEXT NOT NULL CHECK (length(trim(titulo)) > 0),
  descripcion        TEXT NOT NULL DEFAULT '',
  categoria          TEXT NOT NULL
                     CHECK (categoria IN ('Arquitectura', 'Historia', 'Astronomía', 'Naturaleza')),
  fecha_hora         TEXT NOT NULL,                            -- ISO-8601 UTC
  duracion_min       INTEGER NOT NULL CHECK (duracion_min > 0),
  capacidad          INTEGER NOT NULL CHECK (capacidad > 0),
  nombre_grupo       TEXT NOT NULL,
  idioma_base        TEXT NOT NULL DEFAULT 'es' CHECK (idioma_base IN ('es', 'en')),
  estado             TEXT NOT NULL DEFAULT 'PROXIMO'
                     CHECK (estado IN ('PROXIMO', 'EN_VIVO', 'COMPLETADO')),
  id_guia            TEXT REFERENCES participante (id_participante) ON DELETE SET NULL, -- "dirige" 0..1
  id_nodo            TEXT REFERENCES nodo_servidor (id_nodo) ON DELETE SET NULL         -- "aloja"
);
CREATE INDEX idx_tour_fecha ON tour (estado, fecha_hora);

-- ParadaRuta: composición Tour "define ruta" 1..* paradas, cada una recorre una zona.
CREATE TABLE parada_ruta (
  id_parada          INTEGER PRIMARY KEY AUTOINCREMENT,
  id_tour            TEXT NOT NULL REFERENCES tour (id_tour) ON DELETE CASCADE,
  orden              INTEGER NOT NULL CHECK (orden >= 1),
  id_zona            INTEGER NOT NULL REFERENCES zona_geografica (id_zona),
  UNIQUE (id_tour, orden)
);

-- Inscripcion: clase de asociación Avatar * — * Tour ("participa en").
CREATE TABLE inscripcion (
  id_inscripcion       TEXT PRIMARY KEY,                       -- UUID
  id_avatar            TEXT NOT NULL REFERENCES avatar (id_avatar) ON DELETE CASCADE,
  id_tour              TEXT NOT NULL REFERENCES tour (id_tour) ON DELETE CASCADE,
  idioma               TEXT NOT NULL CHECK (idioma IN ('es', 'en')),
  modalidad            TEXT NOT NULL CHECK (modalidad IN ('CON_GUIA', 'SIN_GUIA')),
  recordatorio_activo  INTEGER NOT NULL DEFAULT 1 CHECK (recordatorio_activo IN (0, 1)),
  progreso_porcentaje  INTEGER NOT NULL DEFAULT 0 CHECK (progreso_porcentaje BETWEEN 0 AND 100),
  minutos_explorados   INTEGER NOT NULL DEFAULT 0 CHECK (minutos_explorados >= 0),
  creado_en            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (id_avatar, id_tour)
);
CREATE INDEX idx_inscripcion_tour ON inscripcion (id_tour);

-- Hallazgo: Inscripcion "obtiene" * hallazgos, cada uno "se descubre en" una zona.
CREATE TABLE hallazgo (
  id_hallazgo        INTEGER PRIMARY KEY AUTOINCREMENT,
  id_inscripcion     TEXT NOT NULL REFERENCES inscripcion (id_inscripcion) ON DELETE CASCADE,
  id_zona            INTEGER NOT NULL REFERENCES zona_geografica (id_zona),
  fecha              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  puntos_otorgados   INTEGER NOT NULL DEFAULT 0 CHECK (puntos_otorgados >= 0)
);

-- Constancia: Inscripcion "genera" 0..1 constancia.
CREATE TABLE constancia (
  id_constancia      INTEGER PRIMARY KEY AUTOINCREMENT,
  id_inscripcion     TEXT NOT NULL UNIQUE REFERENCES inscripcion (id_inscripcion) ON DELETE CASCADE,
  fecha_emision      TEXT NOT NULL DEFAULT (date('now'))
);

-- Valoracion: Participante "emite" * valoraciones; Tour "recibe" * valoraciones.
CREATE TABLE valoracion (
  id_valoracion      INTEGER PRIMARY KEY AUTOINCREMENT,
  id_participante    TEXT NOT NULL REFERENCES participante (id_participante) ON DELETE CASCADE,
  id_tour            TEXT NOT NULL REFERENCES tour (id_tour) ON DELETE CASCADE,
  puntuacion         INTEGER NOT NULL CHECK (puntuacion BETWEEN 1 AND 5),
  UNIQUE (id_participante, id_tour)
);

-- Mensaje: Avatar "envía" * mensajes; Tour "contiene" * mensajes.
CREATE TABLE mensaje (
  id_mensaje         INTEGER PRIMARY KEY AUTOINCREMENT,
  id_avatar          TEXT NOT NULL REFERENCES avatar (id_avatar) ON DELETE CASCADE,
  id_tour            TEXT NOT NULL REFERENCES tour (id_tour) ON DELETE CASCADE,
  contenido          TEXT NOT NULL CHECK (length(trim(contenido)) > 0),
  fecha_hora         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
