import { ConflictError } from '../model/errors.js';
import { columnasParticipante, esViolacionUnica, participanteDesdeFila } from './mapeo.js';

const SELECT_PARTICIPANTE = `
  SELECT ${columnasParticipante('p', 'a', '')}, p.password_hash
  FROM participante p
  LEFT JOIN avatar a ON a.id_participante = p.id_participante`;

/**
 * Inserta el participante y su avatar en un solo lote atómico de D1
 * (o se guardan ambos, o ninguno: integridad de la composición).
 * @param {D1Database} db
 * @param {import('../model/Participante.js').Participante} participante
 * @param {string} passwordHash
 */
export async function crear(db, participante, passwordHash) {
  const avatar = participante.avatar;
  try {
    await db.batch([
      db
        .prepare(
          `INSERT INTO participante
             (id_participante, tipo, nombre, apellido, correo, idioma, zona_horaria, nivel, puntos,
              subtitulos_activos, descripcion_imagenes, version, activo, password_hash)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          participante.idParticipante,
          participante.tipo,
          participante.nombre,
          participante.apellido,
          participante.correo,
          participante.idioma,
          participante.zonaHoraria,
          participante.nivel,
          participante.puntos,
          participante.subtitulosActivos ? 1 : 0,
          participante.descripcionImagenes ? 1 : 0,
          participante.version,
          participante.activo ? 1 : 0,
          passwordHash,
        ),
      db
        .prepare(
          `INSERT INTO avatar (id_avatar, id_participante, iniciales, color_hex, rol, estado_conexion, version_estado)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          avatar.idAvatar,
          participante.idParticipante,
          avatar.iniciales,
          avatar.colorHex,
          avatar.rol,
          avatar.estadoConexion,
          avatar.versionEstado,
        ),
    ]);
  } catch (e) {
    if (esViolacionUnica(e) && /correo/.test(/** @type {Error} */ (e).message)) {
      throw new ConflictError('CORREO_DUPLICADO', 'Ya existe una cuenta con ese correo.', 'correo');
    }
    throw e;
  }
}

/**
 * @param {D1Database} db
 * @param {string} correo
 * @returns {Promise<{ participante: import('../model/Participante.js').Participante, passwordHash: string } | null>}
 */
export async function buscarPorCorreo(db, correo) {
  const fila = await db.prepare(`${SELECT_PARTICIPANTE} WHERE p.correo = ?`).bind(correo).first();
  return fila ? { participante: participanteDesdeFila(fila), passwordHash: String(fila.password_hash) } : null;
}

/**
 * @param {D1Database} db
 * @param {string} idParticipante
 */
export async function buscarPorId(db, idParticipante) {
  const fila = await db.prepare(`${SELECT_PARTICIPANTE} WHERE p.id_participante = ?`).bind(idParticipante).first();
  return fila ? participanteDesdeFila(fila) : null;
}
