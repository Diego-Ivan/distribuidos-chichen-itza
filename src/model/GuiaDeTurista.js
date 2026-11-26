import { Participante } from './Participante.js';
import { Rol, TipoParticipante } from './enums.js';
import { ForbiddenError, ValidationError } from './errors.js';
import * as v from './validacion.js';

/**
 * GuiaDeTurista: especialización de Participante con atributos de desempeño y
 * operaciones administrativas.
 */
export class GuiaDeTurista extends Participante {
  #especialidad;
  #toursRealizados;
  /** Atributo derivado (/calificacionPromedio): lo calcula la capa de datos. @type {number | null} */
  #calificacionPromedio;
  /** Asociación "dirige" (guía 0..1 — * tours). @type {Set<import('./Tour.js').Tour>} */
  #tours = new Set();

  /**
   * @param {ConstructorParameters<typeof Participante>[0] & {
   *   especialidad?: string, toursRealizados?: number, calificacionPromedio?: number | null }} datos
   */
  constructor({ especialidad = 'Guía cultural', toursRealizados = 0, calificacionPromedio = null, ...datos }) {
    super(datos);
    this.#especialidad = v.texto(especialidad, 'especialidad', { max: 80 });
    this.#toursRealizados = v.entero(toursRealizados, 'toursRealizados');
    if (calificacionPromedio !== null && (typeof calificacionPromedio !== 'number' || calificacionPromedio < 1 || calificacionPromedio > 5)) {
      throw new ValidationError('VALOR_INVALIDO', 'La calificación promedio debe estar entre 1 y 5.', 'calificacionPromedio');
    }
    this.#calificacionPromedio = calificacionPromedio;
  }

  get tipo() { return TipoParticipante.GUIA; }
  get especialidad() { return this.#especialidad; }
  get toursRealizados() { return this.#toursRealizados; }
  get calificacionPromedio() { return this.#calificacionPromedio; }
  get tours() { return [...this.#tours]; }

  /**
   * Agrega un tour a los que dirige. Mantiene la consistencia bidireccional:
   * el tour también queda apuntando a este guía.
   * @param {import('./Tour.js').Tour} tour
   */
  agregarTour(tour) {
    if (this.#tours.has(tour)) return;
    this.#tours.add(tour);
    if (tour.guia !== this) tour.asignarGuia(this);
  }

  /** @param {import('./Tour.js').Tour} tour */
  quitarTour(tour) {
    if (!this.#tours.delete(tour)) return;
    if (tour.guia === this) tour.asignarGuia(null);
  }

  /**
   * Asigna un rol a un avatar (control de acceso basado en roles). Sólo un guía
   * principal puede otorgar roles de guía.
   * @param {import('./Avatar.js').Avatar} avatar
   * @param {string} rol
   */
  asignarRol(avatar, rol) {
    const otorgaRolDeGuia = rol === Rol.GUIA_PRINCIPAL || rol === Rol.GUIA_ASISTENTE;
    if (otorgaRolDeGuia && this.avatar?.rol !== Rol.GUIA_PRINCIPAL) {
      throw new ForbiddenError('ROL_INSUFICIENTE', 'Sólo un guía principal puede otorgar roles de guía.');
    }
    avatar.cambiarRol(rol);
  }

  toJSON() {
    return {
      ...super.toJSON(),
      especialidad: this.#especialidad,
      toursRealizados: this.#toursRealizados,
      calificacionPromedio: this.#calificacionPromedio,
    };
  }
}
