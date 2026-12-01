import { Valoracion } from '../model/Valoracion.js';
import { Hallazgo } from '../model/Hallazgo.js';
import { EstadisticaRecorrido } from '../model/EstadisticaRecorrido.js';
import { ConflictError, NotFoundError } from '../model/errors.js';
import { EstadoTour } from '../model/enums.js';
import { esViolacionUnica } from './mapeo.js';

/**
 * Persiste una valoración. La unicidad (participante, tour) la garantiza D1.
 * @param {D1Database} db @param {Valoracion} valoracion @returns {Promise<number>} PK asignada
 */
export async function emitir(db, valoracion) {
  try {
    const { meta } = await db
      .prepare(
        `INSERT INTO valoracion (id_participante, id_tour, puntuacion)
         SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM tour WHERE id_tour = ?2)`,
      )
      .bind(valoracion.idParticipante, valoracion.idTour, valoracion.puntuacion)
      .run();
    if (meta.changes === 0) throw new NotFoundError('TOUR_NO_ENCONTRADO', 'El tour no existe.');
    return Number(meta.last_row_id);
  } catch (e) {
    if (esViolacionUnica(e)) throw new ConflictError('YA_VALORADO', 'Ya valoraste este tour.');
    throw e;
  }
}

/**
 * Estadísticas agregadas de un participante para sus tableros.
 * @param {D1Database} db @param {import('../model/Participante.js').Participante} participante
 * @returns {Promise<EstadisticaRecorrido>}
 */
export async function estadisticasDeParticipante(db, participante) {
  const idParticipante = participante.idParticipante;
  const idAvatar = participante.avatar.idAvatar;

  const [resumen, valoraciones, hallazgos] = await db.batch([
    db.prepare(
      `SELECT
         (SELECT COUNT(*) FROM inscripcion i JOIN tour t ON t.id_tour = i.id_tour
           WHERE i.id_avatar = ?1 AND t.estado = ?2) AS tours_completados,
         (SELECT COALESCE(SUM(minutos_explorados), 0) FROM inscripcion WHERE id_avatar = ?1) AS minutos`,
    ).bind(idAvatar, EstadoTour.COMPLETADO),
    db.prepare(`SELECT id_valoracion, id_participante, id_tour, puntuacion
                FROM valoracion WHERE id_participante = ?`).bind(idParticipante),
    db.prepare(
      `SELECT h.id_hallazgo, h.id_inscripcion, h.id_zona, h.fecha, h.puntos_otorgados
       FROM hallazgo h JOIN inscripcion i ON i.id_inscripcion = h.id_inscripcion
       WHERE i.id_avatar = ?`).bind(idAvatar),
  ]);

  const r = resumen.results[0] ?? { tours_completados: 0, minutos: 0 };
  const estadistica = new EstadisticaRecorrido({
    idParticipante, toursCompletados: r.tours_completados, minutosExplorados: r.minutos,
  });
  for (const f of valoraciones.results) {
    estadistica.agregarValoracion(new Valoracion({
      idValoracion: f.id_valoracion, idParticipante: f.id_participante,
      idTour: f.id_tour, puntuacion: f.puntuacion,
    }));
  }
  for (const f of hallazgos.results) {
    estadistica.registrarHallazgo(new Hallazgo({
      idHallazgo: f.id_hallazgo, idInscripcion: f.id_inscripcion,
      idZona: f.id_zona, fecha: f.fecha, puntosOtorgados: f.puntos_otorgados,
    }));
  }
  return estadistica;
}
