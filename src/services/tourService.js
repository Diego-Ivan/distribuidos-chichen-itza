/**
 * Casos de uso del catálogo de tours y de las inscripciones.
 */
import { CategoriaTour, assertEnum } from '../model/enums.js';
import { NotFoundError } from '../model/errors.js';
import * as v from '../model/validacion.js';
import * as inscripcionRepo from '../repo/inscripcionRepo.js';
import * as tourRepo from '../repo/tourRepo.js';
import { obtenerCuentaActiva } from './authService.js';

/** @param {string} idTour */
function idTourValido(idTour) {
  try {
    return v.uuid(idTour, 'idTour');
  } catch {
    throw new NotFoundError('TOUR_NO_ENCONTRADO', 'El tour no existe.');
  }
}

/**
 * @param {D1Database} db
 * @param {{ categoria?: string, q?: string }} filtros
 * @param {import('../security/session.js').ClaimsSesion | null} sesion
 */
export async function listar(db, { categoria, q }, sesion) {
  const filtroCategoria = categoria ? assertEnum(CategoriaTour, categoria, 'categoria') : null;
  const busqueda = q?.trim() ? q.trim().slice(0, 80) : null;
  const tours = await tourRepo.listar(db, {
    categoria: filtroCategoria,
    q: busqueda,
    idAvatar: sesion?.avatarId ?? null,
  });
  return tours.map(({ tour, inscrito }) => ({ ...tour.toJSON(), inscrito }));
}

/**
 * @param {D1Database} db
 * @param {string} idTour
 */
export async function detalle(db, idTour) {
  const tour = await tourRepo.buscarPorId(db, idTourValido(idTour));
  if (!tour) throw new NotFoundError('TOUR_NO_ENCONTRADO', 'El tour no existe.');
  return tour;
}

/**
 * Inscribe al participante de la sesión en un tour.
 * 1. Recarga la cuenta desde D1 (el JWT no se puede revocar; la cuenta pudo darse de baja).
 * 2. Aplica las reglas de negocio en el modelo (Tour.inscribir).
 * 3. Persiste con la inserción condicional atómica (cupo garantizado ante concurrencia).
 *
 * @param {D1Database} db
 * @param {import('../security/session.js').ClaimsSesion} sesion
 * @param {string} idTour
 * @param {Record<string, unknown>} datos
 */
export async function inscribir(db, sesion, idTour, datos) {
  const [participante, tour] = await Promise.all([
    obtenerCuentaActiva(db, sesion.sub),
    tourRepo.buscarPorId(db, idTourValido(idTour)),
  ]);
  if (!tour) throw new NotFoundError('TOUR_NO_ENCONTRADO', 'El tour no existe.');

  const inscripcion = tour.inscribir(
    participante.avatar,
    /** @type {string} */ (datos.idioma),
    /** @type {string} */ (datos.modalidad),
    { recordatorioActivo: /** @type {boolean | undefined} */ (datos.recordatorioActivo ?? true) },
  );
  await inscripcionRepo.guardarSiHayCupo(db, inscripcion);
  return inscripcion;
}

/**
 * @param {D1Database} db
 * @param {import('../security/session.js').ClaimsSesion} sesion
 */
export async function misInscripciones(db, sesion) {
  const participante = await obtenerCuentaActiva(db, sesion.sub);
  return inscripcionRepo.listarPorAvatar(db, participante.avatar);
}
