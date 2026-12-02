import { Avatar } from './Avatar.js';
import { Tour } from './Tour.js';
import { ConflictError, ForbiddenError, ValidationError } from './errors.js';
import * as v from './validacion.js';

/**
 * Mensaje: comunicación enviada por un Avatar dentro de un Tour.
 * Asociaciones del UML: Avatar "envía" (1 — *) y Tour "contiene" (1 — *).
 */
export class Mensaje {
  #idMensaje;
  #contenido;
  #fechaHora;
  /** @type {Avatar} */
  #avatar;
  /** @type {Tour} */
  #tour;

  /**
   * @param {{ idMensaje?: number | null, avatar: Avatar, tour: Tour,
   *           contenido: string, fechaHora?: Date | string }} datos
   */
  constructor({ idMensaje = null, avatar, tour, contenido, fechaHora = new Date() }) {
    if (!(avatar instanceof Avatar)) {
      throw new ValidationError('CAMPO_REQUERIDO', 'El mensaje debe tener un avatar remitente.', 'avatar');
    }
    if (!(tour instanceof Tour)) {
      throw new ValidationError('CAMPO_REQUERIDO', 'El mensaje debe pertenecer a un tour.', 'tour');
    }
    this.#idMensaje = idMensaje === null ? null : v.entero(idMensaje, 'idMensaje', { min: 1 });
    this.#avatar = avatar;
    this.#tour = tour;
    this.#contenido = v.texto(contenido, 'contenido', { max: 1000 });
    this.#fechaHora = v.fecha(fechaHora, 'fechaHora');
  }

  /**
   * Crea un mensaje nuevo y lo vincula en ambos extremos (Avatar y Tour).
   * @param {{ avatar: Avatar, tour: Tour, contenido: string, fechaHora?: Date | string }} datos
   */
  static enviar({ avatar, tour, contenido, fechaHora = new Date() }) {
    if (!(avatar instanceof Avatar)) {
      throw new ValidationError('CAMPO_REQUERIDO', 'El mensaje debe tener un avatar remitente.', 'avatar');
    }
    if (!avatar.participante.activo) {
      throw new ForbiddenError('CUENTA_INACTIVA', 'Tu cuenta fue dada de baja.');
    }
    const mensaje = new this({ avatar, tour, contenido, fechaHora });
    avatar.agregarMensaje(mensaje);
    tour.agregarMensaje(mensaje);
    return mensaje;
  }

  get idMensaje() { return this.#idMensaje; }
  get avatar() { return this.#avatar; }
  get tour() { return this.#tour; }
  get contenido() { return this.#contenido; }
  get fechaHora() { return new Date(this.#fechaHora.getTime()); }

  /** El repositorio fija la PK devuelta por D1 una sola vez. */
  asignarId(id) {
    if (this.#idMensaje !== null) {
      throw new ConflictError('PK_YA_ASIGNADA', 'El mensaje ya tiene identificador.');
    }
    this.#idMensaje = v.entero(id, 'idMensaje', { min: 1 });
  }

  toJSON() {
    return {
      idMensaje: this.#idMensaje,
      idAvatar: this.#avatar.idAvatar,
      remitente: this.#avatar.participante.nombreCompleto,
      iniciales: this.#avatar.iniciales,
      idTour: this.#tour.idTour,
      contenido: this.#contenido,
      fechaHora: this.#fechaHora.toISOString(),
    };
  }
}
