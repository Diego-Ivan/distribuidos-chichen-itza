-- Datos iniciales de RutaSagrada.
-- Necesarios porque la creación de tours, zonas y guías (panel del guía) aún no
-- está implementada. Todas las cuentas de ejemplo usan la contraseña: RutaSagrada2026
-- Los identificadores son UUID fijos y legibles para facilitar las pruebas.

-- Nodos servidores (red distribuida mostrada en guia.html)
INSERT INTO nodo_servidor (id_nodo, region, latencia_ms, carga_porcentaje, estado) VALUES
  ('mx-cdmx', 'Ciudad de México', 18, 62, 'OPERATIVO'),
  ('us-mia',  'Miami',            42, 48, 'OPERATIVO'),
  ('br-sao',  'São Paulo',        87, 76, 'CARGA_ALTA'),
  ('es-mad',  'Madrid',          114, 34, 'OPERATIVO');

INSERT INTO nodo_colabora (id_nodo, id_nodo_par) VALUES
  ('mx-cdmx', 'us-mia'), ('us-mia', 'mx-cdmx'),
  ('mx-cdmx', 'br-sao'), ('br-sao', 'mx-cdmx'),
  ('mx-cdmx', 'es-mad'), ('es-mad', 'mx-cdmx');

-- Zonas geográficas
INSERT INTO zona_geografica (id_zona, nombre, acceso_minimo, nivel_minimo, capacidad_max, estado) VALUES
  (1, 'El Castillo',             'TODOS',    0, 40, 'DISPONIBLE'),
  (2, 'Gran Juego de Pelota',    'CON_GUIA', 0, 30, 'DISPONIBLE'),
  (3, 'Templo de los Guerreros', 'TODOS',    1, 25, 'DISPONIBLE'),
  (4, 'Cenote Sagrado',          'CON_GUIA', 2, 20, 'DISPONIBLE');

-- Guías de turista
INSERT INTO participante
  (id_participante, tipo, nombre, apellido, correo, idioma, nivel, puntos, especialidad, tours_realizados, password_hash)
VALUES
  ('11111111-1111-4111-8111-000000000001', 'GUIA', 'Ana', 'Torres', 'ana.torres@rutasagrada.mx', 'es', 8, 4200,
   'Guía cultural', 31, 'pbkdf2$100000$bjhxKDa0W7_IAcJWHiaLcA$QerBmejJqVVpUbCu5tdwPv37UG0CZp3h94cDsRou4I0'),
  ('11111111-1111-4111-8111-000000000002', 'GUIA', 'Diego', 'Morales', 'diego.morales@rutasagrada.mx', 'es', 9, 5100,
   'Arqueólogo y guía', 42, 'pbkdf2$100000$k-U3ui3p4lyn6K-f53w-1g$nHEhn6eDYvveTTHq0rlhZG3sm6zAq6H2dQ_d4SWziMk'),
  ('11111111-1111-4111-8111-000000000003', 'GUIA', 'Sofía', 'Ramírez', 'sofia.ramirez@rutasagrada.mx', 'es', 10, 6800,
   'Guía cultural principal', 58, 'pbkdf2$100000$YmYasbl3C7XujQH3zI44tA$juY6GteP7JZTxpOsVCWm2cBVzC4hXE-KFmiwc-A2k6k');

-- Participantes de ejemplo
INSERT INTO participante
  (id_participante, tipo, nombre, apellido, correo, idioma, nivel, puntos, subtitulos_activos, password_hash)
VALUES
  ('11111111-1111-4111-8111-000000000004', 'PARTICIPANTE', 'Alex', 'Morgan', 'alex.morgan@ejemplo.com', 'es', 3, 760, 1,
   'pbkdf2$100000$-Li6lgRckJLd5L-h--o_ew$Z_6Vh5p8dJ9yQunBeAgPVYkMozpwyyQ7uX7TQY6F9K0'),
  ('11111111-1111-4111-8111-000000000005', 'PARTICIPANTE', 'María', 'López', 'maria.lopez@ejemplo.com', 'es', 2, 340, 0,
   'pbkdf2$100000$WsR0g4ljbW6VzTmfXskfZg$MHHgZ8TSATGito-GoaSnL900hco6tXwcmmgo3FRNWb0'),
  ('11111111-1111-4111-8111-000000000006', 'PARTICIPANTE', 'Carlos', 'Pérez', 'carlos.perez@ejemplo.com', 'en', 1, 90, 0,
   'pbkdf2$100000$_mOnWi-ulqATwz7NMuBnMg$y4P60YpYJ2N3LMcvDMhj7gRhkduC9i6dW_I_bAzYKrU');

-- Avatares (composición 1–1 con cada participante)
INSERT INTO avatar (id_avatar, id_participante, iniciales, color_hex, rol, estado_conexion, id_nodo) VALUES
  ('22222222-2222-4222-8222-000000000001', '11111111-1111-4111-8111-000000000001', 'AT', '#2F6B5A', 'GUIA_PRINCIPAL', 'DESCONECTADO', 'mx-cdmx'),
  ('22222222-2222-4222-8222-000000000002', '11111111-1111-4111-8111-000000000002', 'DM', '#8A5A2B', 'GUIA_PRINCIPAL', 'DESCONECTADO', 'mx-cdmx'),
  ('22222222-2222-4222-8222-000000000003', '11111111-1111-4111-8111-000000000003', 'SR', '#C8643B', 'GUIA_PRINCIPAL', 'DESCONECTADO', 'es-mad'),
  ('22222222-2222-4222-8222-000000000004', '11111111-1111-4111-8111-000000000004', 'AM', '#C8643B', 'EXPLORADOR',     'DESCONECTADO', 'mx-cdmx'),
  ('22222222-2222-4222-8222-000000000005', '11111111-1111-4111-8111-000000000005', 'ML', '#2F6B5A', 'FOTOGRAFO',      'DESCONECTADO', 'us-mia'),
  ('22222222-2222-4222-8222-000000000006', '11111111-1111-4111-8111-000000000006', 'CP', '#B08D57', 'EXPLORADOR',     'DESCONECTADO', 'br-sao');

-- Tours (fecha_hora en UTC; Chichén Itzá está en UTC-6)
INSERT INTO tour
  (id_tour, codigo, titulo, descripcion, categoria, fecha_hora, duracion_min, capacidad, nombre_grupo, idioma_base, estado, id_guia, id_nodo)
VALUES
  ('33333333-3333-4333-8333-000000000001', 'TOUR-0041', 'Ecos de los mayas',
   'Un recorrido por los principales edificios de la Gran Nivelación narrado en vivo.',
   'Historia', '2026-11-26T18:00:00Z', 120, 25, 'Grupo Quetzal', 'es', 'EN_VIVO',
   '11111111-1111-4111-8111-000000000003', 'mx-cdmx'),
  ('33333333-3333-4333-8333-000000000002', 'TOUR-0042', 'Secretos del Templo de los Guerreros',
   'Recorre el complejo de las Mil Columnas y descubre las ceremonias que dieron forma a este espacio.',
   'Arquitectura', '2026-11-27T21:00:00Z', 75, 20, 'Grupo Jaguar', 'es', 'PROXIMO',
   '11111111-1111-4111-8111-000000000001', 'mx-cdmx'),
  ('33333333-3333-4333-8333-000000000003', 'TOUR-0043', 'El camino hacia el Cenote Sagrado',
   'Explora la antigua calzada ceremonial y comprende la importancia espiritual del cenote.',
   'Naturaleza', '2026-11-28T16:00:00Z', 60, 15, 'Grupo Ceiba', 'es', 'PROXIMO',
   '11111111-1111-4111-8111-000000000002', 'us-mia'),
  ('33333333-3333-4333-8333-000000000004', 'TOUR-0044', 'El gran Juego de Pelota',
   'Recorrido autoguiado por la cancha más grande de Mesoamérica y sus relieves.',
   'Historia', '2026-12-02T15:00:00Z', 45, 2, 'Grupo Pok ta Pok', 'es', 'PROXIMO',
   NULL, 'br-sao'),
  ('33333333-3333-4333-8333-000000000005', 'TOUR-0045', 'El cielo nocturno de Kukulcán',
   'Interpreta las estrellas, los ciclos celestes y la orientación de los edificios mayas.',
   'Astronomía', '2026-12-05T01:30:00Z', 90, 10, 'Grupo Venus', 'en', 'PROXIMO',
   '11111111-1111-4111-8111-000000000003', 'es-mad'),
  -- Tours completados: no aparecen en el catálogo, pero sostienen las valoraciones
  ('33333333-3333-4333-8333-000000000006', 'TOUR-0031', 'La Ruta Puuc y sus mascarones',
   'Recorrido histórico por la arquitectura Puuc.', 'Arquitectura', '2026-10-21T16:00:00Z', 80, 20,
   'Grupo Chaac', 'es', 'COMPLETADO', '11111111-1111-4111-8111-000000000001', 'mx-cdmx'),
  ('33333333-3333-4333-8333-000000000007', 'TOUR-0032', 'El ingenio de los astrónomos mayas',
   'El Caracol y la observación de Venus.', 'Astronomía', '2026-11-13T02:00:00Z', 90, 20,
   'Grupo Lucero', 'es', 'COMPLETADO', '11111111-1111-4111-8111-000000000003', 'es-mad'),
  ('33333333-3333-4333-8333-000000000008', 'TOUR-0033', 'Rituales del Cenote Xtoloc',
   'El segundo cenote de Chichén Itzá.', 'Naturaleza', '2026-11-02T15:00:00Z', 60, 20,
   'Grupo Ixchel', 'es', 'COMPLETADO', '11111111-1111-4111-8111-000000000002', 'us-mia');

-- Paradas de cada ruta
INSERT INTO parada_ruta (id_tour, orden, id_zona) VALUES
  ('33333333-3333-4333-8333-000000000001', 1, 1),
  ('33333333-3333-4333-8333-000000000001', 2, 3),
  ('33333333-3333-4333-8333-000000000001', 3, 2),
  ('33333333-3333-4333-8333-000000000002', 1, 3),
  ('33333333-3333-4333-8333-000000000002', 2, 1),
  ('33333333-3333-4333-8333-000000000003', 1, 1),
  ('33333333-3333-4333-8333-000000000003', 2, 4),
  ('33333333-3333-4333-8333-000000000004', 1, 2),
  ('33333333-3333-4333-8333-000000000005', 1, 1),
  ('33333333-3333-4333-8333-000000000005', 2, 3),
  ('33333333-3333-4333-8333-000000000006', 1, 3),
  ('33333333-3333-4333-8333-000000000007', 1, 1),
  ('33333333-3333-4333-8333-000000000008', 1, 4);

-- Inscripciones históricas (tours completados) y una en el tour en vivo
INSERT INTO inscripcion (id_inscripcion, id_avatar, id_tour, idioma, modalidad, progreso_porcentaje, minutos_explorados) VALUES
  ('44444444-4444-4444-8444-000000000001', '22222222-2222-4222-8222-000000000004', '33333333-3333-4333-8333-000000000006', 'es', 'CON_GUIA', 100, 80),
  ('44444444-4444-4444-8444-000000000002', '22222222-2222-4222-8222-000000000004', '33333333-3333-4333-8333-000000000007', 'es', 'CON_GUIA', 100, 90),
  ('44444444-4444-4444-8444-000000000003', '22222222-2222-4222-8222-000000000005', '33333333-3333-4333-8333-000000000006', 'es', 'CON_GUIA', 100, 75),
  ('44444444-4444-4444-8444-000000000004', '22222222-2222-4222-8222-000000000005', '33333333-3333-4333-8333-000000000008', 'es', 'SIN_GUIA', 100, 60),
  ('44444444-4444-4444-8444-000000000005', '22222222-2222-4222-8222-000000000006', '33333333-3333-4333-8333-000000000007', 'en', 'CON_GUIA', 100, 85),
  ('44444444-4444-4444-8444-000000000006', '22222222-2222-4222-8222-000000000006', '33333333-3333-4333-8333-000000000008', 'en', 'CON_GUIA', 100, 55),
  ('44444444-4444-4444-8444-000000000007', '22222222-2222-4222-8222-000000000004', '33333333-3333-4333-8333-000000000001', 'es', 'CON_GUIA', 64, 41);

-- Valoraciones (de ellas se deriva GuiaDeTurista./calificacionPromedio)
INSERT INTO valoracion (id_participante, id_tour, puntuacion) VALUES
  ('11111111-1111-4111-8111-000000000004', '33333333-3333-4333-8333-000000000006', 5),
  ('11111111-1111-4111-8111-000000000005', '33333333-3333-4333-8333-000000000006', 4),
  ('11111111-1111-4111-8111-000000000004', '33333333-3333-4333-8333-000000000007', 5),
  ('11111111-1111-4111-8111-000000000006', '33333333-3333-4333-8333-000000000007', 5),
  ('11111111-1111-4111-8111-000000000005', '33333333-3333-4333-8333-000000000008', 5),
  ('11111111-1111-4111-8111-000000000006', '33333333-3333-4333-8333-000000000008', 4);
