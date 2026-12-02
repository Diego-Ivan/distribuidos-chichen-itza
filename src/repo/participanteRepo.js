import { ConflictError } from '../model/errors.js';
import { TipoParticipante } from '../model/enums.js';
import { columnasParticipante, esViolacionUnica, participanteDesdeFila } from './mapeo.js';

const SELECT_PARTICIPANTE = `
  SELECT ${columnasParticipante('p', 'a', '')}, p.password_hash,
         a.id_zona AS a_id_zona, z.nombre AS a_zona_nombre, a.id_nodo AS a_id_nodo
  FROM participante p
  LEFT JOIN avatar a ON a.id_participante = p.id_participante
  LEFT JOIN zona_geografica z ON z.id_zona = a.id_zona`;

/** Escapa comodines de LIKE. @param {string} s */
const escaparLike = (s) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * Inserta el participante (o guía) y su avatar en un solo lote atómico de D1
 * (o se guardan ambos, o ninguno: integridad de la composición).
 * @param {D1Database} db
 * @param {import('../model/Participante.js').Participante} participante
 * @param {string} passwordHash
 * @param {{ idZona?: number | null, idNodo?: string | null }} [ubicacion]
 */
export async function crear(db, participante, passwordHash, { idZona = null, idNodo = 'mx-cdmx' } = {}) {
  const avatar = participante.avatar;
  const esGuia = participante.tipo === TipoParticipante.GUIA;
  const especialidad = esGuia ? /** @type {any} */ (participante).especialidad : null;
  const toursRealizados = esGuia ? /** @type {any} */ (participante).toursRealizados : null;
  try {
    await db.batch([
      db
        .prepare(
          `INSERT INTO participante
             (id_participante, tipo, nombre, apellido, correo, idioma, zona_horaria, nivel, puntos,
              subtitulos_activos, descripcion_imagenes, version, activo, especialidad, tours_realizados, password_hash)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
          especialidad,
          toursRealizados,
          passwordHash,
        ),
      db
        .prepare(
          `INSERT INTO avatar (id_avatar, id_participante, iniciales, color_hex, rol, estado_conexion, version_estado, id_zona, id_nodo)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          avatar.idAvatar,
          participante.idParticipante,
          avatar.iniciales,
          avatar.colorHex,
          avatar.rol,
          avatar.estadoConexion,
          avatar.versionEstado,
          idZona,
          idNodo,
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

/**
 * Lista cuentas activas (con su avatar, zona actual y nodo) para el panel del guía.
 * @param {D1Database} db
 * @param {{ q?: string | null, rol?: string | null }} [filtros]
 */
export async function listar(db, { q = null, rol = null } = {}) {
  const patron = q ? `%${escaparLike(q)}%` : null;
  const { results } = await db
    .prepare(
      `${SELECT_PARTICIPANTE}
       WHERE p.activo = 1
         AND (?1 IS NULL OR a.rol = ?1)
         AND (?2 IS NULL OR p.nombre LIKE ?2 ESCAPE '\\' OR p.apellido LIKE ?2 ESCAPE '\\'
              OR p.correo LIKE ?2 ESCAPE '\\' OR a.rol LIKE ?2 ESCAPE '\\')
       ORDER BY p.tipo DESC, p.nombre, p.apellido`,
    )
    .bind(rol, patron)
    .all();

  return results.map((fila) => ({
    participante: participanteDesdeFila(fila),
    idZona: fila.a_id_zona ?? null,
    zonaNombre: fila.a_zona_nombre ?? null,
    idNodo: fila.a_id_nodo ?? null,
  }));
}

/**
 * Actualiza los datos personales y preferencias del participante y opcionalmente su avatar.
 * @param {D1Database} db
 * @param {import('../model/Participante.js').Participante} participante
 * @param {{ idZona?: number | null, actualizarZona?: boolean, actualizarAvatar?: boolean }} [opciones]
 */
export async function actualizar(db, participante, { idZona = null, actualizarZona = false, actualizarAvatar = false } = {}) {
  const sentencias = [
    db
      .prepare(
        `UPDATE participante
         SET nombre = ?, apellido = ?, idioma = ?, zona_horaria = ?,
             subtitulos_activos = ?, descripcion_imagenes = ?, version = ?, activo = ?
         WHERE id_participante = ?`,
      )
      .bind(
        participante.nombre,
        participante.apellido,
        participante.idioma,
        participante.zonaHoraria,
        participante.subtitulosActivos ? 1 : 0,
        participante.descripcionImagenes ? 1 : 0,
        participante.version,
        participante.activo ? 1 : 0,
        participante.idParticipante,
      ),
  ];

  const avatar = participante.avatar;
  if (avatar && (actualizarAvatar || actualizarZona)) {
    if (actualizarZona) {
      sentencias.push(
        db
          .prepare(
            `UPDATE avatar
             SET color_hex = ?, rol = ?, estado_conexion = ?, version_estado = ?, id_zona = ?
             WHERE id_avatar = ?`,
          )
          .bind(
            avatar.colorHex,
            avatar.rol,
            avatar.estadoConexion,
            avatar.versionEstado,
            idZona,
            avatar.idAvatar,
          ),
      );
    } else {
      sentencias.push(
        db
          .prepare(
            `UPDATE avatar
             SET color_hex = ?, rol = ?, estado_conexion = ?, version_estado = ?
             WHERE id_avatar = ?`,
          )
          .bind(
            avatar.colorHex,
            avatar.rol,
            avatar.estadoConexion,
            avatar.versionEstado,
            avatar.idAvatar,
          ),
      );
    }
  }
  await db.batch(sentencias);
}

/**
 * Actualiza únicamente el estado de conexión del avatar (login/logout).
 * @param {D1Database} db
 * @param {import('../model/Avatar.js').Avatar} avatar
 */
export async function actualizarConexionAvatar(db, avatar) {
  await db
    .prepare(
      `UPDATE avatar SET estado_conexion = ?, version_estado = ?
       WHERE id_avatar = ?`,
    )
    .bind(avatar.estadoConexion, avatar.versionEstado, avatar.idAvatar)
    .run();
}

/**
 * Persiste la baja lógica del participante y desconecta su avatar atómicamente.
 * @param {D1Database} db
 * @param {import('../model/Participante.js').Participante} participante
 */
export async function darDeBaja(db, participante) {
  const avatar = participante.avatar;
  const sentencias = [
    db
      .prepare(`UPDATE participante SET activo = 0, version = ? WHERE id_participante = ?`)
      .bind(participante.version, participante.idParticipante),
  ];
  if (avatar) {
    sentencias.push(
      db
        .prepare(`UPDATE avatar SET estado_conexion = 'DESCONECTADO', id_zona = NULL, version_estado = version_estado + 1 WHERE id_avatar = ?`)
        .bind(avatar.idAvatar),
    );
  }
  await db.batch(sentencias);
}
