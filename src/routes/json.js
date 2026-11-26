import { DomainError, ValidationError } from '../model/errors.js';

/**
 * Lee el cuerpo como objeto JSON. Exigir application/json también protege contra
 * CSRF: un formulario de otro sitio no puede enviar ese Content-Type sin una
 * verificación previa (preflight) de CORS, que esta API nunca autoriza.
 * @param {import('hono').Context} c
 * @returns {Promise<Record<string, unknown>>}
 */
export async function leerJson(c) {
  const tipo = c.req.header('content-type') ?? '';
  if (!tipo.toLowerCase().startsWith('application/json')) {
    throw new DomainError('TIPO_NO_SOPORTADO', 'El cuerpo debe enviarse como application/json.', { status: 415 });
  }
  let cuerpo;
  try {
    cuerpo = await c.req.json();
  } catch {
    throw new DomainError('JSON_INVALIDO', 'El cuerpo de la petición no es JSON válido.', { status: 400 });
  }
  if (cuerpo === null || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) {
    throw new ValidationError('JSON_INVALIDO', 'Se esperaba un objeto JSON.');
  }
  return cuerpo;
}
