/**
 * Hash de contraseñas con PBKDF2-SHA256 mediante Web Crypto (disponible en Workers).
 * Formato almacenado: pbkdf2$<iteraciones>$<sal base64url>$<hash base64url>
 *
 * 100 000 iteraciones es el máximo que permite el runtime de Workers para PBKDF2.
 */

const ITERACIONES = 100_000;
const BYTES_SAL = 16;
const BITS_HASH = 256;

const encoder = new TextEncoder();

/** @param {Uint8Array} bytes */
function aBase64Url(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** @param {string} texto */
function deBase64Url(texto) {
  const b64 = texto.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/**
 * @param {string} password
 * @param {Uint8Array} sal
 * @param {number} iteraciones
 * @returns {Promise<Uint8Array>}
 */
async function derivar(password, sal, iteraciones) {
  const clave = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iteraciones },
    clave,
    BITS_HASH,
  );
  return new Uint8Array(bits);
}

/**
 * @param {string} password
 * @returns {Promise<string>}
 */
export async function hashPassword(password) {
  const sal = crypto.getRandomValues(new Uint8Array(BYTES_SAL));
  const hash = await derivar(password, sal, ITERACIONES);
  return `pbkdf2$${ITERACIONES}$${aBase64Url(sal)}$${aBase64Url(hash)}`;
}

/**
 * Compara en tiempo constante la contraseña contra el hash almacenado.
 * @param {string} password
 * @param {string} almacenado
 * @returns {Promise<boolean>}
 */
export async function verifyPassword(password, almacenado) {
  const partes = almacenado.split('$');
  if (partes.length !== 4 || partes[0] !== 'pbkdf2') return false;
  const iteraciones = Number(partes[1]);
  if (!Number.isInteger(iteraciones) || iteraciones < 1 || iteraciones > ITERACIONES) return false;

  const esperado = deBase64Url(partes[3]);
  const calculado = await derivar(password, deBase64Url(partes[2]), iteraciones);
  if (calculado.byteLength !== esperado.byteLength) return false;
  return crypto.subtle.timingSafeEqual(calculado, esperado);
}

/**
 * Hash ficticio para igualar el tiempo de respuesta cuando el correo no existe
 * (evita enumerar cuentas midiendo la latencia del login).
 */
export const HASH_SENUELO =
  'pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
