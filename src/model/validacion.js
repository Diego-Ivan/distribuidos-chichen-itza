/**
 * Restricciones de integridad reutilizables (nulos, dominios, rangos, formatos).
 * Cada función devuelve el valor normalizado o lanza ValidationError.
 */
import { ValidationError } from './errors.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const COLOR_HEX = /^#[0-9a-f]{6}$/i;

/**
 * Texto obligatorio, recortado, con longitud máxima.
 * @param {unknown} valor
 * @param {string} campo
 * @param {{ max?: number, min?: number }} [opciones]
 */
export function texto(valor, campo, { max = 120, min = 1 } = {}) {
  if (typeof valor !== 'string' || valor.trim().length < min) {
    throw new ValidationError('CAMPO_REQUERIDO', `El campo "${campo}" es obligatorio.`, campo);
  }
  const limpio = valor.trim();
  if (limpio.length > max) {
    throw new ValidationError(
      'TEXTO_DEMASIADO_LARGO',
      `El campo "${campo}" admite como máximo ${max} caracteres.`,
      campo,
    );
  }
  return limpio;
}

/**
 * Entero dentro de un rango (inclusive).
 * @param {unknown} valor
 * @param {string} campo
 * @param {{ min?: number, max?: number }} [opciones]
 */
export function entero(valor, campo, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (!Number.isInteger(valor) || /** @type {number} */ (valor) < min || /** @type {number} */ (valor) > max) {
    throw new ValidationError(
      'ENTERO_FUERA_DE_RANGO',
      `El campo "${campo}" debe ser un entero entre ${min} y ${max}.`,
      campo,
    );
  }
  return /** @type {number} */ (valor);
}

/** @param {unknown} valor @param {string} campo */
export function booleano(valor, campo) {
  if (typeof valor !== 'boolean') {
    throw new ValidationError('VALOR_INVALIDO', `El campo "${campo}" debe ser verdadero o falso.`, campo);
  }
  return valor;
}

/** Llave primaria UUID. @param {unknown} valor @param {string} campo */
export function uuid(valor, campo) {
  if (typeof valor !== 'string' || !UUID.test(valor)) {
    throw new ValidationError('UUID_INVALIDO', `El campo "${campo}" debe ser un UUID.`, campo);
  }
  return valor.toLowerCase();
}

/** Correo electrónico normalizado a minúsculas. @param {unknown} valor */
export function correo(valor, campo = 'correo') {
  const limpio = texto(valor, campo, { max: 254 }).toLowerCase();
  if (!CORREO.test(limpio)) {
    throw new ValidationError('CORREO_INVALIDO', 'Escribe un correo electrónico válido.', campo);
  }
  return limpio;
}

/** @param {unknown} valor @param {string} campo */
export function colorHex(valor, campo = 'colorHex') {
  if (typeof valor !== 'string' || !COLOR_HEX.test(valor)) {
    throw new ValidationError('COLOR_INVALIDO', `El campo "${campo}" debe tener el formato #RRGGBB.`, campo);
  }
  return valor.toUpperCase();
}

/** Fecha válida (acepta Date o texto ISO-8601). @param {unknown} valor @param {string} campo */
export function fecha(valor, campo) {
  const f = valor instanceof Date ? new Date(valor.getTime()) : new Date(/** @type {any} */ (valor));
  if (valor == null || Number.isNaN(f.getTime())) {
    throw new ValidationError('FECHA_INVALIDA', `El campo "${campo}" debe ser una fecha válida.`, campo);
  }
  return f;
}

/** Zona horaria IANA reconocida por el runtime. @param {unknown} valor */
export function zonaHoraria(valor, campo = 'zonaHoraria') {
  const limpio = texto(valor, campo, { max: 64 });
  try {
    new Intl.DateTimeFormat('es', { timeZone: limpio });
  } catch {
    throw new ValidationError('ZONA_HORARIA_INVALIDA', 'La zona horaria no es válida.', campo);
  }
  return limpio;
}
