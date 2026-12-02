/**
 * Sesión basada en JWT (HS256) guardado en una cookie HttpOnly.
 *
 * Al ser un token firmado y autocontenido, cualquier instancia del Worker, en
 * cualquier ubicación de la red de Cloudflare, puede validarlo sin consultar a la
 * base de datos ni coordinarse con otros nodos (transparencia de ubicación).
 * El costo es que no puede revocarse antes de expirar; por eso las operaciones
 * de escritura vuelven a comprobar en D1 que la cuenta siga activa.
 */
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { sign, verify } from 'hono/jwt';

export const COOKIE_SESION = 'session';
const ALG = 'HS256';
const DURACION_NORMAL_S = 8 * 60 * 60; // 8 horas
const DURACION_RECORDAR_S = 30 * 24 * 60 * 60; // 30 días

/**
 * @typedef {{ sub: string, tipo: string, avatarId: string, rol: string, iat: number, exp: number }} ClaimsSesion
 */

/** @param {import('hono').Context} c */
function secreto(c) {
  const s = c.env.JWT_SECRET;
  if (!s || s.length < 32) {
    throw new Error('JWT_SECRET no está configurado (mínimo 32 caracteres).');
  }
  return s;
}

/** En HTTPS (producción y pruebas) marca la cookie como Secure; en http://localhost permite probar en Safari. */
const esHttps = (c) => new URL(c.req.url).protocol === 'https:';

/**
 * Emite el token y lo coloca en la cookie de sesión.
 * @param {import('hono').Context} c
 * @param {import('../model/Participante.js').Participante} participante
 * @param {boolean} recordar
 */
export async function issueSession(c, participante, recordar = false) {
  const ahora = Math.floor(Date.now() / 1000);
  const duracion = recordar ? DURACION_RECORDAR_S : DURACION_NORMAL_S;
  /** @type {ClaimsSesion} */
  const claims = {
    sub: participante.idParticipante,
    tipo: participante.tipo,
    avatarId: participante.avatar.idAvatar,
    rol: participante.avatar.rol,
    iat: ahora,
    exp: ahora + duracion,
  };
  const token = await sign(claims, secreto(c), ALG);
  setCookie(c, COOKIE_SESION, token, {
    httpOnly: true,
    secure: esHttps(c),
    sameSite: 'Lax',
    path: '/',
    // Sin "recordar" la cookie es de sesión del navegador; el JWT expira igualmente a las 8 h.
    ...(recordar ? { maxAge: duracion } : {}),
  });
}

/** @param {import('hono').Context} c */
export function clearSession(c) {
  deleteCookie(c, COOKIE_SESION, { path: '/', secure: esHttps(c), httpOnly: true, sameSite: 'Lax' });
}

/**
 * Devuelve los claims si la cookie trae un token válido y vigente; si no, null.
 * @param {import('hono').Context} c
 * @returns {Promise<ClaimsSesion | null>}
 */
export async function readSession(c) {
  const token = getCookie(c, COOKIE_SESION);
  if (!token) return null;
  try {
    return /** @type {ClaimsSesion} */ (await verify(token, secreto(c), ALG));
  } catch {
    return null;
  }
}
