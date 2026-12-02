import { Mensaje } from '../model/Mensaje.js';
import { columnasParticipante, participanteDesdeFila } from './mapeo.js';

/**
 * Persiste un mensaje enviado dentro de un tour y devuelve su PK asignada por D1.
 * @param {D1Database} db
 * @param {Mensaje} mensaje
 * @returns {Promise<number>}
 */
export async function guardarMensaje(db, mensaje) {
  const { meta } = await db
    .prepare(
      `INSERT INTO mensaje (id_avatar, id_tour, contenido, fecha_hora)
       VALUES (?, ?, ?, ?)`,
    )
    .bind(
      mensaje.avatar.idAvatar,
      mensaje.tour.idTour,
      mensaje.contenido,
      mensaje.fechaHora.toISOString(),
    )
    .run();
  return Number(meta.last_row_id);
}

/**
 * Lista los mensajes más recientes de un tour (en orden cronológico).
 * @param {D1Database} db
 * @param {import('../model/Tour.js').Tour} tour
 * @param {number} [limite]
 * @returns {Promise<Mensaje[]>}
 */
export async function listarMensajesDeTour(db, tour, limite = 50) {
  const { results } = await db
    .prepare(
      `SELECT m.id_mensaje, m.contenido, m.fecha_hora, ${columnasParticipante('p', 'a', '')}
       FROM mensaje m
       JOIN avatar a ON a.id_avatar = m.id_avatar
       JOIN participante p ON p.id_participante = a.id_participante
       WHERE m.id_tour = ?
       ORDER BY m.id_mensaje DESC
       LIMIT ?`,
    )
    .bind(tour.idTour, limite)
    .all();

  return results.reverse().map((fila) => {
    const participante = participanteDesdeFila(fila);
    return new Mensaje({
      idMensaje: Number(fila.id_mensaje),
      avatar: participante.avatar,
      tour,
      contenido: String(fila.contenido),
      fechaHora: String(fila.fecha_hora),
    });
  });
}

/**
 * Persiste un hallazgo y actualiza los puntos y nivel del participante en un lote atómico.
 * @param {D1Database} db
 * @param {import('../model/Hallazgo.js').Hallazgo} hallazgo
 * @param {import('../model/Participante.js').Participante} participante
 * @returns {Promise<number>}
 */
export async function guardarHallazgo(db, hallazgo, participante) {
  const [resHallazgo] = await db.batch([
    db
      .prepare(
        `INSERT INTO hallazgo (id_inscripcion, id_zona, fecha, puntos_otorgados)
         VALUES (?, ?, ?, ?)`,
      )
      .bind(
        hallazgo.idInscripcion,
        hallazgo.idZona,
        hallazgo.fecha.toISOString(),
        hallazgo.puntosOtorgados,
      ),
    db
      .prepare(
        `UPDATE participante SET puntos = ?, nivel = ?, version = ?
         WHERE id_participante = ?`,
      )
      .bind(participante.puntos, participante.nivel, participante.version, participante.idParticipante),
  ]);
  return Number(resHallazgo.meta.last_row_id);
}
