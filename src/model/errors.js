/**
 * Errores de dominio. Cada uno lleva un código estable (para el cliente), un
 * mensaje legible en español y, cuando aplica, el campo que lo provocó.
 * El manejador de errores de la API los traduce al código HTTP indicado en `status`.
 */
export class DomainError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {{ field?: string, status?: number }} [opciones]
   */
  constructor(code, message, { field, status = 400 } = {}) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    this.field = field;
    this.status = status;
  }

  toJSON() {
    return { code: this.code, message: this.message, ...(this.field ? { field: this.field } : {}) };
  }
}

/** Violación de una restricción de integridad sobre un valor (422). */
export class ValidationError extends DomainError {
  constructor(code, message, field) {
    super(code, message, { field, status: 422 });
  }
}

/** La operación choca con el estado actual del sistema (409). */
export class ConflictError extends DomainError {
  constructor(code, message, field) {
    super(code, message, { field, status: 409 });
  }
}

/** Credenciales ausentes o inválidas (401). */
export class AuthError extends DomainError {
  constructor(code = 'NO_AUTENTICADO', message = 'Inicia sesión para continuar.') {
    super(code, message, { status: 401 });
  }
}

/** El usuario está autenticado pero su rol no permite la operación (403). */
export class ForbiddenError extends DomainError {
  constructor(code = 'PROHIBIDO', message = 'No tienes permiso para realizar esta acción.') {
    super(code, message, { status: 403 });
  }
}

/** El recurso solicitado no existe (404). */
export class NotFoundError extends DomainError {
  constructor(code = 'NO_ENCONTRADO', message = 'El recurso solicitado no existe.') {
    super(code, message, { status: 404 });
  }
}
