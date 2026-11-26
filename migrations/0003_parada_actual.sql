-- Navegación de la ruta durante un tour en vivo.
-- Inscripcion.paradaActual guarda el `orden` de la parada en la que está el
-- participante (NULL = aún no comienza). No aparece en el diagrama UML original:
-- se agrega para que el avance sea explícito, y de él se deriva progresoPorcentaje.

ALTER TABLE inscripcion ADD COLUMN parada_actual INTEGER CHECK (parada_actual IS NULL OR parada_actual >= 1);

-- Inscripciones de tours ya concluidos: recorrieron todas las paradas.
UPDATE inscripcion
SET parada_actual = (SELECT MAX(pr.orden) FROM parada_ruta pr WHERE pr.id_tour = inscripcion.id_tour)
WHERE progreso_porcentaje = 100;

-- Inscripción de ejemplo en el tour en vivo «Ecos de los mayas» (3 paradas): va en la segunda.
UPDATE inscripcion
SET parada_actual = 2, progreso_porcentaje = 67
WHERE id_inscripcion = '44444444-4444-4444-8444-000000000007';
