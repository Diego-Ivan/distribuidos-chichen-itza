import { ZonaGeografica } from './ZonaGeografica.js';
import { ValidationError } from './errors.js';
import * as v from './validacion.js';

/** ParadaRuta: elemento ordenado de la ruta de un tour; recorre exactamente una zona. */
export class ParadaRuta {
  #orden;
  /** Asociación "recorre" (* — 1). @type {ZonaGeografica} */
  #zona;

  /** @param {{ orden: number, zona: ZonaGeografica }} datos */
  constructor({ orden, zona }) {
    this.#orden = v.entero(orden, 'orden', { min: 1 });
    if (!(zona instanceof ZonaGeografica)) {
      throw new ValidationError('CAMPO_REQUERIDO', 'Cada parada debe recorrer una zona.', 'zona');
    }
    this.#zona = zona;
  }

  get orden() { return this.#orden; }
  get zona() { return this.#zona; }

  toJSON() {
    return { orden: this.#orden, zona: this.#zona.toJSON() };
  }
}
