import { Inscripcion } from '../model/Inscripcion.js';
import { ConflictError, NotFoundError } from '../model/errors.js';
import { EstadoTour } from '../model/enums.js';
import { COLUMNAS_TOUR, columnasParticipante, esViolacionUnica, tourDesdeFila } from './mapeo.js';

/**
 * Persiste una inscripción sólo si, en el momento de escribir, el tour sigue
 * abierto y con cupo.
 *
 * La validación del dominio (Tour.inscribir) usa un conteo leído antes. Si dos
 * participantes piden el último lugar al mismo tiempo, ambos pasarían esa
 * validación. Por eso la condición se repite dentro de una sola sentencia
 * INSERT … SELECT … WHERE: D1 serializa las escrituras en su réplica primaria,
 * así que la comprobación del cupo y la inserción son atómicas y sólo una gana
 * (consistencia fuerte para el invariante "inscritos ≤ capacidad").
 *
 * @param {D1Database} db
 * @param {Inscripcion} inscripcion
 */
export async function guardarSiHayCupo(db, inscripcion) {
  const idTour = inscripcion.tour.idTour;
  const idAvatar = inscripcion.avatar.idAvatar;
  let resultado;
  try {
    resultado = await db
      .prepare(
        `INSERT INTO inscripcion
           (id_inscripcion, id_avatar, id_tour, idioma, modalidad, recordatorio_activo,
            progreso_porcentaje, minutos_explorados, creado_en)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9
         WHERE EXISTS (
           SELECT 1 FROM tour t
           WHERE t.id_tour = ?3
             AND t.estado <> ?10
             AND (SELECT COUNT(*) FROM inscripcion i WHERE i.id_tour = ?3) < t.capacidad
         )`,
      )
      .bind(
        inscripcion.idInscripcion,
        idAvatar,
        idTour,
        inscripcion.idioma,
        inscripcion.modalidad,
        inscripcion.recordatorioActivo ? 1 : 0,
        inscripcion.progresoPorcentaje,
        inscripcion.minutosExplorados,
        inscripcion.creadoEn.toISOString(),
        EstadoTour.COMPLETADO,
      )
      .run();
  } catch (e) {
    if (esViolacionUnica(e)) throw new ConflictError('YA_INSCRITO', 'Ya estás inscrito en este tour.');
    throw e;
  }

  if (resultado.meta.changes === 1) return;

  // No se insertó: averiguar el motivo para responder con el error preciso.
  const estado = await db
    .prepare(
      `SELECT t.estado,
              EXISTS (SELECT 1 FROM inscripcion i WHERE i.id_tour = t.id_tour AND i.id_avatar = ?2) AS inscrito
       FROM tour t WHERE t.id_tour = ?1`,
    )
    .bind(idTour, idAvatar)
    .first();
  if (!estado) throw new NotFoundError('TOUR_NO_ENCONTRADO', 'El tour no existe.');
  if (estado.inscrito === 1) throw new ConflictError('YA_INSCRITO', 'Ya estás inscrito en este tour.');
  if (estado.estado === EstadoTour.COMPLETADO) throw new ConflictError('TOUR_COMPLETADO', 'Este tour ya concluyó.');
  throw new ConflictError('TOUR_LLENO', 'Ya no hay lugares disponibles en este tour.');
}

/**
 * Inscripciones de un avatar, con su tour, de la más próxima a la más lejana.
 * @param {D1Database} db
 * @param {import('../model/Avatar.js').Avatar} avatar
 * @returns {Promise<Inscripcion[]>}
 */
export async function listarPorAvatar(db, avatar) {
  const { results } = await db
    .prepare(
      `SELECT i.id_inscripcion, i.idioma AS i_idioma, i.modalidad, i.recordatorio_activo,
              i.progreso_porcentaje, i.minutos_explorados, i.creado_en,
              ${COLUMNAS_TOUR}, ${columnasParticipante('g', 'ga', 'g_')}
       FROM inscripcion i
       JOIN tour t ON t.id_tour = i.id_tour
       LEFT JOIN participante g ON g.id_participante = t.id_guia
       LEFT JOIN avatar ga ON ga.id_participante = g.id_participante
       WHERE i.id_avatar = ?
       ORDER BY t.fecha_hora`,
    )
    .bind(avatar.idAvatar)
    .all();

  const guias = new Map();
  return results.map((fila) => {
    const inscripcion = new Inscripcion({
      idInscripcion: fila.id_inscripcion,
      avatar,
      tour: tourDesdeFila(fila, guias),
      idioma: fila.i_idioma,
      modalidad: fila.modalidad,
      recordatorioActivo: fila.recordatorio_activo === 1,
      progresoPorcentaje: fila.progreso_porcentaje,
      minutosExplorados: fila.minutos_explorados,
      creadoEn: fila.creado_en,
    });
    avatar.agregarInscripcion(inscripcion);
    return inscripcion;
  });
}
