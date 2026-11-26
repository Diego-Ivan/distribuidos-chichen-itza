/**
 * Casos de uso del catálogo de tours y de las inscripciones.
 */
import { CategoriaTour, assertEnum } from '../model/enums.js';
import { ConflictError, NotFoundError, ValidationError } from '../model/errors.js';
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

/**
 * Vista del recorrido en vivo: la inscripción, el tour con su ruta y la siguiente parada.
 * @param {import('../model/Inscripcion.js').Inscripcion} inscripcion
 */
export function recorridoJSON(inscripcion) {
  const siguiente = inscripcion.siguienteParada();
  return {
    inscripcion: inscripcion.toJSON(),
    tour: inscripcion.tour.toJSON(),
    siguiente: siguiente ? siguiente.toJSON() : null,
  };
}

/**
 * @param {D1Database} db
 * @param {import('../model/Participante.js').Participante} participante
 * @param {string} idTour
 */
async function cargarRecorrido(db, participante, idTour) {
  const tour = await tourRepo.buscarPorId(db, idTourValido(idTour));
  if (!tour) throw new NotFoundError('TOUR_NO_ENCONTRADO', 'El tour no existe.');
  const inscripcion = await inscripcionRepo.buscarDelAvatar(db, participante.avatar, tour);
  if (!inscripcion) throw new NotFoundError('NO_INSCRITO', 'No estás inscrito en este tour.');
  return inscripcion;
}

/**
 * Recorrido del tour en vivo en el que participa el usuario, o null si no hay ninguno.
 * @param {D1Database} db
 * @param {import('../security/session.js').ClaimsSesion} sesion
 */
export async function recorridoEnVivo(db, sesion) {
  const participante = await obtenerCuentaActiva(db, sesion.sub);
  const idTour = await inscripcionRepo.tourEnVivoDelAvatar(db, participante.avatar.idAvatar);
  return idTour ? cargarRecorrido(db, participante, idTour) : null;
}

/**
 * Avanza a la siguiente parada (botón «Ir a la siguiente parada»).
 * El cliente envía la parada en la que cree estar; si no coincide con la guardada
 * (otra pestaña ya avanzó), se responde 409 en lugar de saltarse una parada.
 *
 * @param {D1Database} db
 * @param {import('../security/session.js').ClaimsSesion} sesion
 * @param {string} idTour
 * @param {Record<string, unknown>} datos  { paradaActual: number | null }
 */
export async function avanzarParada(db, sesion, idTour, datos) {
  const esperada = datos.paradaActual;
  if (esperada !== undefined && esperada !== null && !Number.isInteger(esperada)) {
    throw new ValidationError('VALOR_INVALIDO', 'paradaActual debe ser un entero o null.', 'paradaActual');
  }
  const participante = await obtenerCuentaActiva(db, sesion.sub);
  const inscripcion = await cargarRecorrido(db, participante, idTour);

  const paradaAnterior = inscripcion.paradaActual;
  if (esperada !== undefined && esperada !== paradaAnterior) {
    throw new ConflictError(
      'RECORRIDO_DESACTUALIZADO',
      'Tu recorrido avanzó desde otra pestaña o dispositivo. Actualizamos tu posición.',
    );
  }
  const versionAvatarAnterior = participante.avatar.versionEstado;
  inscripcion.avanzar();
  await inscripcionRepo.guardarAvance(db, inscripcion, { paradaAnterior, versionAvatarAnterior });
  return inscripcion;
}
