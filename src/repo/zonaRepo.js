import { ZonaGeografica } from '../model/ZonaGeografica.js';
import { ConflictError } from '../model/errors.js';
import { esViolacionUnica } from './mapeo.js';

const SELECT_ZONA = `
  SELECT z.id_zona, z.nombre, z.acceso_minimo, z.nivel_minimo, z.capacidad_max, z.estado,
         (SELECT COUNT(*) FROM avatar a WHERE a.id_zona = z.id_zona) AS ocupacion
  FROM zona_geografica z`;

/** @param {Record<string, any>} fila */
function zonaDesdeFila(fila) {
  return new ZonaGeografica({
    idZona: fila.id_zona,
    nombre: fila.nombre,
    accesoMinimo: fila.acceso_minimo,
    nivelMinimo: fila.nivel_minimo,
    capacidadMax: fila.capacidad_max,
    ocupacionActual: fila.ocupacion ?? 0,
    estado: fila.estado,
  });
}

/**
 * Todas las zonas geográficas con su ocupación actual de avatares.
 * @param {D1Database} db
 * @returns {Promise<ZonaGeografica[]>}
 */
export async function listar(db) {
  const { results } = await db.prepare(`${SELECT_ZONA} ORDER BY z.id_zona`).all();
  return results.map(zonaDesdeFila);
}

/**
 * @param {D1Database} db
 * @param {number} idZona
 * @returns {Promise<ZonaGeografica | null>}
 */
export async function buscarPorId(db, idZona) {
  const fila = await db.prepare(`${SELECT_ZONA} WHERE z.id_zona = ?`).bind(idZona).first();
  return fila ? zonaDesdeFila(fila) : null;
}

/**
 * Busca varias zonas por sus IDs en una sola consulta.
 * @param {D1Database} db
 * @param {number[]} ids
 * @returns {Promise<Map<number, ZonaGeografica>>}
 */
export async function buscarPorIds(db, ids) {
  const unicos = [...new Set(ids)];
  if (unicos.length === 0) return new Map();
  const placeholders = unicos.map(() => '?').join(', ');
  const { results } = await db
    .prepare(`${SELECT_ZONA} WHERE z.id_zona IN (${placeholders})`)
    .bind(...unicos)
    .all();
  return new Map(results.map((f) => {
    const z = zonaDesdeFila(f);
    return [z.idZona, z];
  }));
}

/**
 * Crea una nueva zona geográfica en D1.
 * @param {D1Database} db
 * @param {{ nombre: string, accesoMinimo: string, nivelMinimo: number, capacidadMax: number, estado: string }} datos
 * @returns {Promise<ZonaGeografica>}
 */
export async function crear(db, datos) {
  try {
    const { meta } = await db
      .prepare(
        `INSERT INTO zona_geografica (nombre, acceso_minimo, nivel_minimo, capacidad_max, estado)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .bind(datos.nombre, datos.accesoMinimo, datos.nivelMinimo, datos.capacidadMax, datos.estado)
      .run();
    return new ZonaGeografica({
      idZona: Number(meta.last_row_id),
      ...datos,
      ocupacionActual: 0,
    });
  } catch (e) {
    if (esViolacionUnica(e)) {
      throw new ConflictError('ZONA_DUPLICADA', 'Ya existe una zona geográfica con ese nombre.', 'nombre');
    }
    throw e;
  }
}

/**
 * Persiste los cambios de una ZonaGeografica ya validada por el dominio.
 * @param {D1Database} db
 * @param {ZonaGeografica} zona
 */
export async function actualizar(db, zona) {
  try {
    await db
      .prepare(
        `UPDATE zona_geografica
         SET nombre = ?, acceso_minimo = ?, nivel_minimo = ?, capacidad_max = ?, estado = ?
         WHERE id_zona = ?`,
      )
      .bind(
        zona.nombre,
        zona.accesoMinimo,
        zona.nivelMinimo,
        zona.capacidadMax,
        zona.estado,
        zona.idZona,
      )
      .run();
  } catch (e) {
    if (esViolacionUnica(e)) {
      throw new ConflictError('ZONA_DUPLICADA', 'Ya existe una zona geográfica con ese nombre.', 'nombre');
    }
    throw e;
  }
}
