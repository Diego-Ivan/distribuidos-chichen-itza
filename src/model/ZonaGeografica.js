import { AccesoMinimo, EstadoZona, assertEnum } from './enums.js';
import { ValidationError } from './errors.js';
import * as v from './validacion.js';

/** ZonaGeografica: área del sitio arqueológico con reglas de acceso por rol. */
export class ZonaGeografica {
  #idZona;
  #nombre;
  #accesoMinimo;
  #nivelMinimo;
  #capacidadMax;
  /** Atributo derivado (/ocupacionActual): lo calcula la capa de datos. */
  #ocupacionActual;
  #estado;

  /**
   * @param {{ idZona: number, nombre: string, accesoMinimo?: string, nivelMinimo?: number,
   *           capacidadMax: number, ocupacionActual?: number, estado?: string }} datos
   */
  constructor({
    idZona,
    nombre,
    accesoMinimo = AccesoMinimo.TODOS,
    nivelMinimo = 0,
    capacidadMax,
    ocupacionActual = 0,
    estado = EstadoZona.DISPONIBLE,
  }) {
    this.#idZona = v.entero(idZona, 'idZona', { min: 1 });
    this.#nombre = v.texto(nombre, 'nombre', { max: 80 });
    this.#accesoMinimo = assertEnum(AccesoMinimo, accesoMinimo, 'accesoMinimo');
    this.#nivelMinimo = v.entero(nivelMinimo, 'nivelMinimo');
    this.#capacidadMax = v.entero(capacidadMax, 'capacidadMax', { min: 1 });
    this.#ocupacionActual = v.entero(ocupacionActual, 'ocupacionActual');
    if (this.#ocupacionActual > this.#capacidadMax) {
      throw new ValidationError('OCUPACION_EXCEDIDA', 'La ocupación no puede superar la capacidad.', 'ocupacionActual');
    }
    this.#estado = assertEnum(EstadoZona, estado, 'estado');
  }

  get idZona() { return this.#idZona; }
  get nombre() { return this.#nombre; }
  get accesoMinimo() { return this.#accesoMinimo; }
  get nivelMinimo() { return this.#nivelMinimo; }
  get capacidadMax() { return this.#capacidadMax; }
  get ocupacionActual() { return this.#ocupacionActual; }
  get estado() { return this.#estado; }

  /**
   * Evalúa estado operativo, cupo, nivel mínimo y regla de acceso por rol.
   * @param {import('./Avatar.js').Avatar} avatar
   * @param {import('./Tour.js').Tour | null} tour
   */
  permiteAcceso(avatar, tour = null) {
    if (this.#estado !== EstadoZona.DISPONIBLE) return false;
    if (this.#ocupacionActual >= this.#capacidadMax) return false;
    if (avatar.esGuia()) return true;
    if (avatar.participante.nivel < this.#nivelMinimo) return false;
    switch (this.#accesoMinimo) {
      case AccesoMinimo.TODOS:
        return true;
      case AccesoMinimo.CON_GUIA:
        return Boolean(tour?.guia);
      default: // SOLO_GUIAS
        return false;
    }
  }

  toJSON() {
    return {
      idZona: this.#idZona,
      nombre: this.#nombre,
      accesoMinimo: this.#accesoMinimo,
      nivelMinimo: this.#nivelMinimo,
      capacidadMax: this.#capacidadMax,
      ocupacionActual: this.#ocupacionActual,
      estado: this.#estado,
    };
  }
}
