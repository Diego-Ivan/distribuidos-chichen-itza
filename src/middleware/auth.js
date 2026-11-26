/**
 * Middlewares de autenticación y autorización basada en roles.
 * Dejan los claims de la sesión en c.get('sesion').
 */
import { AuthError, ForbiddenError } from '../model/errors.js';
import { readSession } from '../security/session.js';

/** Lee la sesión si existe, sin exigirla (p. ej. el catálogo público). */
export const optionalAuth = async (c, next) => {
  c.set('sesion', await readSession(c));
  await next();
};

/** Exige una sesión válida; responde 401 en caso contrario. */
export const requireAuth = async (c, next) => {
  const sesion = await readSession(c);
  if (!sesion) throw new AuthError();
  c.set('sesion', sesion);
  await next();
};

/**
 * Exige un tipo de cuenta concreto (control de acceso basado en roles).
 * Debe ir después de requireAuth.
 * @param {...string} tipos
 */
export const requireTipo = (...tipos) => async (c, next) => {
  const sesion = c.get('sesion');
  if (!sesion || !tipos.includes(sesion.tipo)) throw new ForbiddenError();
  await next();
};
