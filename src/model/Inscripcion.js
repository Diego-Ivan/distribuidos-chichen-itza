import { Idioma, ModalidadTour, assertEnum } from './enums.js';
import { ValidationError } from './errors.js';
import * as v from './validacion.js';

/**
 * Inscripcion: clase de asociación entre Avatar y Tour ("participa en").
 * Registra la modalidad, el idioma y el avance del participante en ese tour.
 *
 * Las reglas de negocio (cupo, guía, estado del tour) se aplican en Tour.inscribir();
 * aquí sólo se validan las restricciones de integridad de cada atributo.
 */
export class Inscripcion {
  #idInscripcion;
  /** @type {import('./Avatar.js').Avatar} */
  #avatar;
  /** @type {import('./Tour.js').Tour} */
  #tour;
  #idioma;
  #modalidad;
  #recordatorioActivo;
  #progresoPorcentaje;
  #minutosExplorados;
  #creadoEn;

  /**
   * @param {{ idInscripcion: string, avatar: import('./Avatar.js').Avatar,
   *           tour: import('./Tour.js').Tour, idioma: string, modalidad: string,
   *           recordatorioActivo?: boolean, progresoPorcentaje?: number,
   *           minutosExplorados?: number, creadoEn?: Date | string }} datos
   */
  constructor({
    idInscripcion,
    avatar,
    tour,
    idioma,
    modalidad,
    recordatorioActivo = true,
    progresoPorcentaje = 0,
    minutosExplorados = 0,
    creadoEn = new Date(),
  }) {
    if (!avatar) throw new ValidationError('CAMPO_REQUERIDO', 'La inscripción requiere un avatar.', 'avatar');
    if (!tour) throw new ValidationError('CAMPO_REQUERIDO', 'La inscripción requiere un tour.', 'tour');
    this.#idInscripcion = v.uuid(idInscripcion, 'idInscripcion');
    this.#avatar = avatar;
    this.#tour = tour;
    this.#idioma = assertEnum(Idioma, idioma, 'idioma');
    this.#modalidad = assertEnum(ModalidadTour, modalidad, 'modalidad');
    this.#recordatorioActivo = v.booleano(recordatorioActivo, 'recordatorioActivo');
    this.#progresoPorcentaje = v.entero(progresoPorcentaje, 'progresoPorcentaje', { max: 100 });
    this.#minutosExplorados = v.entero(minutosExplorados, 'minutosExplorados');
    this.#creadoEn = v.fecha(creadoEn, 'creadoEn');
  }

  get idInscripcion() { return this.#idInscripcion; }
  get avatar() { return this.#avatar; }
  get tour() { return this.#tour; }
  get idioma() { return this.#idioma; }
  get modalidad() { return this.#modalidad; }
  get recordatorioActivo() { return this.#recordatorioActivo; }
  get progresoPorcentaje() { return this.#progresoPorcentaje; }
  get minutosExplorados() { return this.#minutosExplorados; }
  get creadoEn() { return new Date(this.#creadoEn.getTime()); }

  toJSON() {
    return {
      idInscripcion: this.#idInscripcion,
      idAvatar: this.#avatar.idAvatar,
      tour: this.#tour.resumen(),
      idioma: this.#idioma,
      modalidad: this.#modalidad,
      recordatorioActivo: this.#recordatorioActivo,
      progresoPorcentaje: this.#progresoPorcentaje,
      minutosExplorados: this.#minutosExplorados,
      creadoEn: this.#creadoEn.toISOString(),
    };
  }
}
