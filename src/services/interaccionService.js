import { Mensaje } from '../model/Mensaje.js';
import { Valoracion } from '../model/Valoracion.js';
import { ConflictError, NotFoundError } from '../model/errors.js';
import * as v from '../model/validacion.js';
import * as inscripcionRepo from '../repo/inscripcionRepo.js';
import * as interaccionRepo from '../repo/interaccionRepo.js';
import * as tourRepo from '../repo/tourRepo.js';
import * as valoracionRepo from '../repo/valoracionRepo.js';
import { obtenerCuentaActiva } from './authService.js';

function idTourValido(idTour) {
  try { return v.uuid(idTour, 'idTour'); }
  catch { throw new NotFoundError('TOUR_NO_ENCONTRADO', 'El tour no existe.'); }
}

/** El participante de la sesión emite una valoración (1..5) sobre un tour. */
export async function valorar(db, sesion, idTour, datos) {
  const participante = await obtenerCuentaActiva(db, sesion.sub);
  const valoracion = Valoracion.emitir({
    idParticipante: participante.idParticipante,
    idTour: idTourValido(idTour),
    puntuacion: /** @type {number} */ (datos.puntuacion),
  });
  const id = await valoracionRepo.emitir(db, valoracion);
  valoracion.asignarId(id);
  return valoracion;
}

/** Estadísticas y reputación del participante de la sesión. */
export async function estadisticas(db, sesion) {
  const participante = await obtenerCuentaActiva(db, sesion.sub);
  const est = await valoracionRepo.estadisticasDeParticipante(db, participante);
  return { ...est.toJSON(), nivel: participante.nivel, puntos: participante.puntos };
}

/** Mensajes del chat de un tour. */
export async function listarMensajes(db, idTour) {
  const tour = await tourRepo.buscarPorId(db, idTourValido(idTour));
  if (!tour) throw new NotFoundError('TOUR_NO_ENCONTRADO', 'El tour no existe.');
  return interaccionRepo.listarMensajesDeTour(db, tour);
}

/** Envía un mensaje dentro de un tour usando Mensaje.enviar(). */
export async function enviarMensaje(db, sesion, idTour, datos) {
  const [participante, tour] = await Promise.all([
    obtenerCuentaActiva(db, sesion.sub),
    tourRepo.buscarPorId(db, idTourValido(idTour)),
  ]);
  if (!tour) throw new NotFoundError('TOUR_NO_ENCONTRADO', 'El tour no existe.');
  const mensaje = Mensaje.enviar({
    avatar: participante.avatar,
    tour,
    contenido: /** @type {string} */ (datos.contenido),
  });
  const id = await interaccionRepo.guardarMensaje(db, mensaje);
  mensaje.asignarId(id);
  return mensaje;
}

/** Registra un hallazgo en la parada actual del tour en vivo y suma puntos al participante. */
export async function registrarHallazgo(db, sesion, idTour, datos = {}) {
  const [participante, tour] = await Promise.all([
    obtenerCuentaActiva(db, sesion.sub),
    tourRepo.buscarPorId(db, idTourValido(idTour)),
  ]);
  if (!tour) throw new NotFoundError('TOUR_NO_ENCONTRADO', 'El tour no existe.');
  const inscripcion = await inscripcionRepo.buscarDelAvatar(db, participante.avatar, tour);
  if (!inscripcion) throw new NotFoundError('NO_INSCRITO', 'No estás inscrito en este tour.');

  const parada = tour.paradas.find((p) => p.orden === inscripcion.paradaActual);
  if (!parada) {
    throw new ConflictError('SIN_PARADA_ACTUAL', 'Avanza a una parada del recorrido antes de registrar un hallazgo.');
  }
  if (participante.avatar.estadoConexion === 'DESCONECTADO') participante.avatar.conectar();
  participante.avatar.moverA(parada.zona, tour);

  const puntos = datos.puntosOtorgados !== undefined ? Number(datos.puntosOtorgados) : 50;
  const hallazgo = parada.zona.registrarHallazgo(participante.avatar, { puntosOtorgados: puntos });
  const id = await interaccionRepo.guardarHallazgo(db, hallazgo, participante);
  hallazgo.asignarId(id);
  return { hallazgo, nivel: participante.nivel, puntos: participante.puntos };
}
