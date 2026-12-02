import { Inscripcion } from './Inscripcion.js';
import { EstadoTour } from './enums.js';
import { ConflictError, ValidationError } from './errors.js';
import * as v from './validacion.js';

/**
 * Constancia: certificado de participación generado al completar un recorrido.
 * Asociación del UML: Inscripcion "genera" (1 — 0..1) Constancia.
 */
export class Constancia {
  #idConstancia;
  #fechaEmision;
  /** @type {Inscripcion} */
  #inscripcion;

  /**
   * @param {{ idConstancia?: number | null, inscripcion: Inscripcion, fechaEmision?: Date | string }} datos
   */
  constructor({ idConstancia = null, inscripcion, fechaEmision = new Date() }) {
    if (!(inscripcion instanceof Inscripcion)) {
      throw new ValidationError('CAMPO_REQUERIDO', 'La constancia debe vincularse a una inscripción.', 'inscripcion');
    }
    this.#idConstancia = idConstancia === null ? null : v.entero(idConstancia, 'idConstancia', { min: 1 });
    this.#inscripcion = inscripcion;
    this.#fechaEmision = v.fecha(fechaEmision, 'fechaEmision');
  }

  /**
   * Emite la constancia de una inscripción completada y la vincula (multiplicidad 0..1).
   * @param {Inscripcion} inscripcion
   */
  static generarPara(inscripcion) {
    if (!(inscripcion instanceof Inscripcion)) {
      throw new ValidationError('CAMPO_REQUERIDO', 'La constancia debe vincularse a una inscripción.', 'inscripcion');
    }
    const completada = inscripcion.progresoPorcentaje === 100 || inscripcion.tour.estado === EstadoTour.COMPLETADO;
    if (!completada) {
      throw new ConflictError(
        'RECORRIDO_INCOMPLETO',
        'La constancia sólo se genera al completar el recorrido.',
      );
    }
    const constancia = new this({ inscripcion });
    inscripcion.asignarConstancia(constancia);
    return constancia;
  }

  get idConstancia() { return this.#idConstancia; }
  get inscripcion() { return this.#inscripcion; }
  get fechaEmision() { return new Date(this.#fechaEmision.getTime()); }

  /** El repositorio fija la PK devuelta por D1 una sola vez. */
  asignarId(id) {
    if (this.#idConstancia !== null) {
      throw new ConflictError('PK_YA_ASIGNADA', 'La constancia ya tiene identificador.');
    }
    this.#idConstancia = v.entero(id, 'idConstancia', { min: 1 });
  }

  /**
   * Operación +descargar() del UML.
   * Genera la representación lista para descarga/exportación de la constancia.
   */
  descargar() {
    const participante = this.#inscripcion.avatar.participante;
    const tour = this.#inscripcion.tour;
    return {
      folio: this.#idConstancia ? `RS-${String(this.#idConstancia).padStart(6, '0')}` : 'RS-PENDIENTE',
      participante: participante.nombreCompleto,
      tour: tour.titulo,
      codigoTour: tour.codigo,
      fechaEmision: this.#fechaEmision.toISOString().slice(0, 10),
      minutosExplorados: this.#inscripcion.minutosExplorados,
    };
  }

  toJSON() {
    return {
      idConstancia: this.#idConstancia,
      idInscripcion: this.#inscripcion.idInscripcion,
      fechaEmision: this.#fechaEmision.toISOString().slice(0, 10),
    };
  }
}
