import { Valoracion } from '../model/Valoracion.js';
import { NotFoundError } from '../model/errors.js';
import * as v from '../model/validacion.js';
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
