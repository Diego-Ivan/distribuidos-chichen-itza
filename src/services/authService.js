/**
 * Casos de uso de identidad: registro, autenticación y consulta de la cuenta.
 */
import { Participante } from '../model/Participante.js';
import { TipoParticipante } from '../model/enums.js';
import { AuthError, ForbiddenError, ValidationError } from '../model/errors.js';
import * as v from '../model/validacion.js';
import * as participanteRepo from '../repo/participanteRepo.js';
import { HASH_SENUELO, hashPassword, verifyPassword } from '../security/password.js';

const PERFILES = Object.freeze({ participante: '/participante.html', guia: '/guia.html' });

/** @param {unknown} password */
export function validarPassword(password) {
  if (typeof password !== 'string' || password.length < 8) {
    throw new ValidationError('PASSWORD_DEBIL', 'La contraseña debe tener al menos 8 caracteres.', 'password');
  }
  if (password.length > 128) {
    throw new ValidationError('TEXTO_DEMASIADO_LARGO', 'La contraseña admite como máximo 128 caracteres.', 'password');
  }
  return password;
}

/**
 * Alta de una cuenta de participante. Las cuentas de guía no se crean por
 * autorregistro: las da de alta un guía principal (control de acceso por roles).
 * @param {D1Database} db
 * @param {Record<string, unknown>} datos
 */
export async function registrar(db, datos) {
  const participante = Participante.registrar({
    nombre: /** @type {string} */ (datos.nombre),
    apellido: /** @type {string} */ (datos.apellido),
    correo: /** @type {string} */ (datos.correo),
    idioma: /** @type {string | undefined} */ (datos.idioma ?? undefined),
    zonaHoraria: /** @type {string | undefined} */ (datos.zonaHoraria ?? undefined),
  });
  const password = validarPassword(datos.password);
  await participanteRepo.crear(db, participante, await hashPassword(password));
  return participante;
}

/**
 * Verifica credenciales y el perfil elegido en la pantalla de acceso.
 * @param {D1Database} db
 * @param {Record<string, unknown>} datos
 * @returns {Promise<{ participante: Participante, redirect: string }>}
 */
export async function autenticar(db, { correo, password, perfil = 'participante' }) {
  if (typeof perfil !== 'string' || !Object.hasOwn(PERFILES, perfil)) {
    throw new ValidationError('VALOR_FUERA_DE_DOMINIO', 'Elige si entras como participante o como guía.', 'perfil');
  }
  if (typeof password !== 'string' || password.length === 0) {
    throw new ValidationError('CAMPO_REQUERIDO', 'Escribe tu contraseña.', 'password');
  }
  const correoNormalizado = v.correo(correo);

  const encontrado = await participanteRepo.buscarPorCorreo(db, correoNormalizado);
  // Se verifica siempre un hash (real o señuelo) para que el tiempo de respuesta
  // no revele si el correo está registrado.
  const valida = await verifyPassword(password, encontrado?.passwordHash ?? HASH_SENUELO);
  if (!encontrado || !valida || !encontrado.participante.activo) {
    throw new AuthError('CREDENCIALES_INVALIDAS', 'El correo o la contraseña no son correctos.');
  }

  const { participante } = encontrado;
  // Un guía también es participante (herencia), pero no a la inversa.
  if (perfil === 'guia' && participante.tipo !== TipoParticipante.GUIA) {
    throw new ForbiddenError('PERFIL_NO_AUTORIZADO', 'Esta cuenta no tiene perfil de guía.');
  }
  if (participante.avatar && participante.avatar.estadoConexion === 'DESCONECTADO') {
    participante.avatar.conectar();
    await participanteRepo.actualizarConexionAvatar(db, participante.avatar);
  }
  return { participante, redirect: PERFILES[perfil] };
}

/**
 * Marca al avatar como desconectado al cerrar sesión.
 * @param {D1Database} db
 * @param {string} idParticipante
 */
export async function cerrarSesion(db, idParticipante) {
  const participante = await participanteRepo.buscarPorId(db, idParticipante);
  if (!participante || !participante.avatar) return;
  participante.avatar.desconectar();
  await participanteRepo.actualizarConexionAvatar(db, participante.avatar);
}

/**
 * Actualiza el perfil personal y preferencias de accesibilidad/avatar del participante en sesión.
 * @param {D1Database} db
 * @param {string} idParticipante
 * @param {Record<string, unknown>} datos
 */
export async function actualizarPerfil(db, idParticipante, datos) {
  const participante = await obtenerCuentaActiva(db, idParticipante);
  const cambios = {};
  for (const campo of ['nombre', 'apellido', 'idioma', 'zonaHoraria', 'subtitulosActivos', 'descripcionImagenes']) {
    if (datos[campo] !== undefined) cambios[campo] = datos[campo];
  }
  if (Object.keys(cambios).length > 0) {
    participante.modificar(cambios);
  }
  let actualizarAvatar = false;
  if (datos.colorHex !== undefined && participante.avatar) {
    participante.avatar.cambiarColor(/** @type {string} */ (datos.colorHex));
    actualizarAvatar = true;
  }
  await participanteRepo.actualizar(db, participante, { actualizarAvatar });
  return participante;
}

/**
 * @param {D1Database} db
 * @param {string} idParticipante
 */
export async function obtenerCuentaActiva(db, idParticipante) {
  const participante = await participanteRepo.buscarPorId(db, idParticipante);
  if (!participante || !participante.activo) {
    throw new AuthError('SESION_INVALIDA', 'Tu sesión ya no es válida. Inicia sesión de nuevo.');
  }
  return participante;
}
