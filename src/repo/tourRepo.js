import { ParadaRuta } from '../model/ParadaRuta.js';
import { ZonaGeografica } from '../model/ZonaGeografica.js';
import { EstadoTour } from '../model/enums.js';
import { COLUMNAS_TOUR, columnasParticipante, tourDesdeFila } from './mapeo.js';

/** @param {string} [columnasExtra] */
const selectTour = (columnasExtra = '') => `
  SELECT ${columnasExtra} ${COLUMNAS_TOUR}, ${columnasParticipante('g', 'ga', 'g_')}
  FROM tour t
  LEFT JOIN participante g ON g.id_participante = t.id_guia
  LEFT JOIN avatar ga ON ga.id_participante = g.id_participante`;

/** Escapa los comodines de LIKE en el texto que escribe el usuario. @param {string} s */
const escaparLike = (s) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * Catálogo: tours que aún no concluyen, ordenados por fecha.
 * @param {D1Database} db
 * @param {{ categoria?: string | null, q?: string | null, idAvatar?: string | null }} filtros
 * @returns {Promise<Array<{ tour: import('../model/Tour.js').Tour, inscrito: boolean }>>}
 */
export async function listar(db, { categoria = null, q = null, idAvatar = null } = {}) {
  const patron = q ? `%${escaparLike(q)}%` : null;
  const { results } = await db
    .prepare(
      `${selectTour('EXISTS (SELECT 1 FROM inscripcion ia WHERE ia.id_tour = t.id_tour AND ia.id_avatar = ?1) AS inscrito,')}
       WHERE t.estado <> ?2
         AND (?3 IS NULL OR t.categoria = ?3)
         AND (?4 IS NULL OR t.titulo LIKE ?4 ESCAPE '\\' OR t.descripcion LIKE ?4 ESCAPE '\\')
       ORDER BY t.fecha_hora`,
    )
    .bind(idAvatar, EstadoTour.COMPLETADO, categoria, patron)
    .all();

  const guias = new Map();
  return results.map((fila) => ({ tour: tourDesdeFila(fila, guias), inscrito: fila.inscrito === 1 }));
}

/**
 * Tour con su ruta de paradas.
 * @param {D1Database} db
 * @param {string} idTour
 */
export async function buscarPorId(db, idTour) {
  const [filaTour, paradas] = await db.batch([
    db.prepare(`${selectTour()} WHERE t.id_tour = ?`).bind(idTour),
    db
      .prepare(
        `SELECT pr.orden, z.id_zona, z.nombre, z.acceso_minimo, z.nivel_minimo, z.capacidad_max, z.estado,
                (SELECT COUNT(*) FROM avatar av WHERE av.id_zona = z.id_zona) AS ocupacion
         FROM parada_ruta pr JOIN zona_geografica z ON z.id_zona = pr.id_zona
         WHERE pr.id_tour = ? ORDER BY pr.orden`,
      )
      .bind(idTour),
  ]);
  const fila = filaTour.results[0];
  if (!fila) return null;

  const tour = tourDesdeFila(fila);
  for (const p of paradas.results) {
    tour.agregarParada(
      new ParadaRuta({
        orden: p.orden,
        zona: new ZonaGeografica({
          idZona: p.id_zona,
          nombre: p.nombre,
          accesoMinimo: p.acceso_minimo,
          nivelMinimo: p.nivel_minimo,
          capacidadMax: p.capacidad_max,
          ocupacionActual: p.ocupacion,
          estado: p.estado,
        }),
      }),
    );
  }
  return tour;
}
