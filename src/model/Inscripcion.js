import { Hallazgo } from './Hallazgo.js';
import { EstadoConexion, EstadoTour, Idioma, ModalidadTour, assertEnum } from './enums.js';
import { ConflictError, ForbiddenError, ValidationError } from './errors.js';
import * as v from './validacion.js';

/**
 * Inscripcion: clase de asociación entre Avatar y Tour ("participa en").
 * Registra la modalidad, el idioma y el avance del participante en ese tour.
 *
 * Las reglas de negocio de la inscripción (cupo, guía, estado del tour) se aplican en
 * Tour.inscribir(); el avance por la ruta durante el tour en vivo, en avanzar().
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
  /** `orden` de la ParadaRuta actual; null mientras no comienza el recorrido. @type {number | null} */
  #paradaActual;
  #creadoEn;
  /** Asociación "obtiene" (1 — *). @type {Set<Hallazgo>} */
  #hallazgos = new Set();
  /** Asociación "genera" (1 — 0..1). @type {import('./Constancia.js').Constancia | null} */
  #constancia = null;

  /**
   * @param {{ idInscripcion: string, avatar: import('./Avatar.js').Avatar,
   *           tour: import('./Tour.js').Tour, idioma: string, modalidad: string,
   *           recordatorioActivo?: boolean, progresoPorcentaje?: number,
   *           minutosExplorados?: number, paradaActual?: number | null,
   *           creadoEn?: Date | string }} datos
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
    paradaActual = null,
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
    this.#paradaActual = paradaActual === null ? null : v.entero(paradaActual, 'paradaActual', { min: 1 });
    const ordenes = tour.paradas.map((p) => p.orden);
    if (this.#paradaActual !== null && ordenes.length > 0 && !ordenes.includes(this.#paradaActual)) {
      throw new ValidationError('PARADA_INEXISTENTE', 'La parada actual no pertenece a la ruta del tour.', 'paradaActual');
    }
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
  get paradaActual() { return this.#paradaActual; }
  get creadoEn() { return new Date(this.#creadoEn.getTime()); }
  get hallazgos() { return [...this.#hallazgos]; }
  get constancia() { return this.#constancia; }

  /**
   * Registra un hallazgo obtenido durante esta inscripción (asociación "obtiene").
   * @param {Hallazgo} hallazgo
   */
  agregarHallazgo(hallazgo) {
    if (!(hallazgo instanceof Hallazgo) || hallazgo.idInscripcion !== this.#idInscripcion) {
      throw new ValidationError('ASOCIACION_INVALIDA', 'El hallazgo no pertenece a esta inscripción.', 'hallazgo');
    }
    this.#hallazgos.add(hallazgo);
  }

  /**
   * Vincula la constancia generada para esta inscripción (multiplicidad 0..1).
   * @param {import('./Constancia.js').Constancia} constancia
   */
  asignarConstancia(constancia) {
    if (!constancia || constancia.inscripcion !== this) {
      throw new ValidationError('ASOCIACION_INVALIDA', 'La constancia no pertenece a esta inscripción.', 'constancia');
    }
    if (this.#constancia && this.#constancia !== constancia) {
      throw new ConflictError('CONSTANCIA_YA_GENERADA', 'Esta inscripción ya tiene una constancia emitida.', 'constancia');
    }
    this.#constancia = constancia;
  }

  /** Siguiente parada de la ruta, o null si ya está en la última. */
  siguienteParada() {
    const actual = this.#paradaActual ?? 0;
    return this.#tour.paradas.find((p) => p.orden > actual) ?? null;
  }

  /**
   * Avanza a la siguiente parada de la ruta (botón «Ir a la siguiente parada»).
   * Sólo durante un tour en vivo. El avatar se mueve a la zona de esa parada, lo que
   * aplica las reglas de acceso por rol, nivel y cupo de ZonaGeografica.permiteAcceso().
   * El progreso se deriva de cuántas paradas lleva: 100 % al llegar a la última.
   * @returns {import('./ParadaRuta.js').ParadaRuta} la parada a la que llegó
   */
  avanzar() {
    if (this.#tour.estado !== EstadoTour.EN_VIVO) {
      throw new ConflictError('TOUR_NO_EN_VIVO', 'Sólo puedes avanzar por la ruta mientras el tour está en vivo.');
    }
    const siguiente = this.siguienteParada();
    if (!siguiente) {
      throw new ConflictError('RECORRIDO_TERMINADO', 'Ya llegaste a la última parada del recorrido.');
    }
    // Se verifica el acceso antes de modificar el avatar, para no dejarlo a medio cambiar.
    if (!this.#avatar.puedeAcceder(siguiente.zona, this.#tour)) {
      throw new ForbiddenError('ACCESO_DENEGADO', `Tu rol o nivel no permite entrar a ${siguiente.zona.nombre}.`);
    }
    if (this.#avatar.estadoConexion === EstadoConexion.DESCONECTADO) this.#avatar.conectar();
    this.#avatar.moverA(siguiente.zona, this.#tour);

    const paradas = this.#tour.paradas;
    this.#paradaActual = siguiente.orden;
    this.#progresoPorcentaje = Math.round(((paradas.indexOf(siguiente) + 1) / paradas.length) * 100);
    return siguiente;
  }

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
      paradaActual: this.#paradaActual,
      creadoEn: this.#creadoEn.toISOString(),
    };
  }
}
