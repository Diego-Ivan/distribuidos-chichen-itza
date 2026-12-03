import { ParadaRuta } from '../model/ParadaRuta.js';
import { ZonaGeografica } from '../model/ZonaGeografica.js';
import { EstadoTour } from '../model/enums.js';
import { ConflictError } from '../model/errors.js';
import { COLUMNAS_TOUR, columnasParticipante, esViolacionUnica, tourDesdeFila } from './mapeo.js';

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

/**
 * Lista todos los tours (en vivo primero, luego próximos y completados) para administración.
 * @param {D1Database} db
 */
export async function listarTodos(db) {
  const { results } = await db
    .prepare(
      `${selectTour('t.id_nodo AS t_id_nodo,')}
       ORDER BY CASE t.estado WHEN 'EN_VIVO' THEN 0 WHEN 'PROXIMO' THEN 1 ELSE 2 END, t.fecha_hora`,
    )
    .all();

  const guias = new Map();
  return results.map((fila) => ({
    tour: tourDesdeFila(fila, guias),
    idNodo: fila.t_id_nodo ?? null,
  }));
}

/**
 * Inserta un tour y sus paradas de ruta en un lote atómico de D1.
 * @param {D1Database} db
 * @param {import('../model/Tour.js').Tour} tour
 */
export async function crear(db, tour) {
  const sentencias = [
    db
      .prepare(
        `INSERT INTO tour
           (id_tour, codigo, titulo, descripcion, categoria, fecha_hora, duracion_min,
            capacidad, nombre_grupo, idioma_base, estado, id_guia, id_nodo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        tour.idTour,
        tour.codigo,
        tour.titulo,
        tour.descripcion,
        tour.categoria,
        tour.fechaHora.toISOString(),
        tour.duracionMin,
        tour.capacidad,
        tour.nombreGrupo,
        tour.idiomaBase,
        tour.estado,
        tour.guia?.idParticipante ?? null,
        tour.nodo?.idNodo ?? null,
      ),
    ...tour.paradas.map((p) =>
      db
        .prepare(`INSERT INTO parada_ruta (id_tour, orden, id_zona) VALUES (?, ?, ?)`)
        .bind(tour.idTour, p.orden, p.zona.idZona),
    ),
  ];

  try {
    await db.batch(sentencias);
  } catch (e) {
    if (esViolacionUnica(e)) {
      throw new ConflictError('CODIGO_DUPLICADO', 'Ya existe un tour con ese código.', 'codigo');
    }
    throw e;
  }
}

/**
 * Actualiza el estado operativo de un tour (PROXIMO, EN_VIVO, COMPLETADO).
 * @param {D1Database} db
 * @param {import('../model/Tour.js').Tour} tour
 */
export async function actualizarEstado(db, tour) {
  await db
    .prepare(`UPDATE tour SET estado = ? WHERE id_tour = ?`)
    .bind(tour.estado, tour.idTour)
    .run();
}

/**
 * Métricas agregadas para el tablero «Resumen de operaciones» del panel del guía.
 * @param {D1Database} db
 */
export async function resumenOperaciones(db) {
  const [conteos, red, guiaDestacado, tourVivo] = await db.batch([
    db.prepare(
      `SELECT
         (SELECT COUNT(*) FROM participante WHERE activo = 1) AS participantes_activos,
         (SELECT COUNT(*) FROM avatar WHERE estado_conexion <> 'DESCONECTADO') AS avatares_en_linea,
         (SELECT COUNT(*) FROM tour WHERE estado <> 'COMPLETADO') AS tours_abiertos,
         (SELECT COUNT(*) FROM tour WHERE estado = 'EN_VIVO') AS tours_en_vivo,
         (SELECT COUNT(*) FROM zona_geografica WHERE estado = 'DISPONIBLE') AS zonas_disponibles,
         (SELECT COUNT(*) FROM zona_geografica) AS zonas_totales`,
    ),
    db.prepare(
      `SELECT COUNT(*) AS total_nodos,
              SUM(CASE WHEN estado <> 'FUERA_DE_SERVICIO' THEN 1 ELSE 0 END) AS nodos_activos,
              ROUND(AVG(latencia_ms)) AS latencia_promedio
       FROM nodo_servidor`,
    ),
    db.prepare(
      `SELECT p.id_participante, p.nombre, p.apellido, p.especialidad, p.tours_realizados,
              a.iniciales,
              ROUND(AVG(v.puntuacion), 1) AS calificacion
       FROM participante p
       LEFT JOIN avatar a ON a.id_participante = p.id_participante
       LEFT JOIN tour t ON t.id_guia = p.id_participante
       LEFT JOIN valoracion v ON v.id_tour = t.id_tour
       WHERE p.tipo = 'GUIA' AND p.activo = 1
       GROUP BY p.id_participante
       ORDER BY calificacion DESC, p.tours_realizados DESC
       LIMIT 1`,
    ),
    db.prepare(`SELECT id_tour FROM tour WHERE estado = 'EN_VIVO' ORDER BY fecha_hora LIMIT 1`),
  ]);

  const c = conteos.results[0] ?? {};
  const r = red.results[0] ?? {};
  const g = guiaDestacado.results[0] ?? null;
  const tv = tourVivo.results[0] ? await buscarPorId(db, String(tourVivo.results[0].id_tour)) : null;

  const totalNodos = Number(r.total_nodos ?? 0);
  const nodosActivos = Number(r.nodos_activos ?? 0);
  const disponibilidad = totalNodos > 0 ? Number(((nodosActivos / totalNodos) * 100).toFixed(1)) : 100;

  return {
    participantesActivos: Number(c.participantes_activos ?? 0),
    avataresEnLinea: Number(c.avatares_en_linea ?? 0),
    toursAbiertos: Number(c.tours_abiertos ?? 0),
    toursEnVivo: Number(c.tours_en_vivo ?? 0),
    zonasDisponibles: Number(c.zonas_disponibles ?? 0),
    zonasTotales: Number(c.zonas_totales ?? 0),
    red: {
      totalNodos,
      nodosActivos,
      disponibilidad,
      latenciaPromedioMs: Number(r.latencia_promedio ?? 0),
    },
    guiaDestacado: g
      ? {
          idParticipante: g.id_participante,
          nombre: `${g.nombre} ${g.apellido}`,
          iniciales: g.iniciales ?? `${String(g.nombre)[0]}${String(g.apellido)[0]}`,
          especialidad: g.especialidad ?? 'Guía cultural',
          toursRealizados: Number(g.tours_realizados ?? 0),
          calificacionPromedio: g.calificacion ?? null,
        }
      : null,
    tourEnVivo: tv ? tv.toJSON() : null,
  };
}
