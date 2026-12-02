import { Hallazgo } from './Hallazgo.js';
import { AccesoMinimo, EstadoTour, EstadoZona, assertEnum } from './enums.js';
import { ConflictError, ValidationError } from './errors.js';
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
  /** Asociación "se descubre en" (1 — *). @type {Set<Hallazgo>} */
  #hallazgos = new Set();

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
  get hallazgos() { return [...this.#hallazgos]; }

  /**
   * Actualiza la configuración y reglas de acceso de la zona de forma atómica.
   * Invocada por GuiaDeTurista.configurarZona().
   * @param {Partial<{ nombre: string, accesoMinimo: string, nivelMinimo: number,
   *                   capacidadMax: number, estado: string }>} cambios
   */
  configurar(cambios) {
    const nuevo = {
      nombre: cambios.nombre === undefined ? this.#nombre : v.texto(cambios.nombre, 'nombre', { max: 80 }),
      accesoMinimo: cambios.accesoMinimo === undefined
        ? this.#accesoMinimo : assertEnum(AccesoMinimo, cambios.accesoMinimo, 'accesoMinimo'),
      nivelMinimo: cambios.nivelMinimo === undefined
        ? this.#nivelMinimo : v.entero(cambios.nivelMinimo, 'nivelMinimo'),
      capacidadMax: cambios.capacidadMax === undefined
        ? this.#capacidadMax : v.entero(cambios.capacidadMax, 'capacidadMax', { min: 1 }),
      estado: cambios.estado === undefined
        ? this.#estado : assertEnum(EstadoZona, cambios.estado, 'estado'),
    };
    if (this.#ocupacionActual > nuevo.capacidadMax) {
      throw new ValidationError('OCUPACION_EXCEDIDA', 'La capacidad no puede ser menor que la ocupación actual.', 'capacidadMax');
    }
    this.#nombre = nuevo.nombre;
    this.#accesoMinimo = nuevo.accesoMinimo;
    this.#nivelMinimo = nuevo.nivelMinimo;
    this.#capacidadMax = nuevo.capacidadMax;
    this.#estado = nuevo.estado;
  }

  /**
   * Registra un hallazgo descubierto en esta zona (asociación "se descubre en").
   * @param {Hallazgo} hallazgo
   */
  agregarHallazgo(hallazgo) {
    if (!(hallazgo instanceof Hallazgo) || hallazgo.idZona !== this.#idZona) {
      throw new ValidationError('ASOCIACION_INVALIDA', 'El hallazgo no corresponde a esta zona.', 'hallazgo');
    }
    this.#hallazgos.add(hallazgo);
  }

  /**
   * Operación +registrarHallazgo(a : Avatar) : Hallazgo del UML.
   * Valida que el avatar esté ubicado en esta zona y cuente con una inscripción activa;
   * crea el Hallazgo, lo vincula a la Inscripcion y a esta Zona, y suma los puntos al Participante.
   * @param {import('./Avatar.js').Avatar} avatar
   * @param {{ puntosOtorgados?: number }} [opciones]
   */
  registrarHallazgo(avatar, { puntosOtorgados = 50 } = {}) {
    if (!avatar || !avatar.participante) {
      throw new ValidationError('CAMPO_REQUERIDO', 'Se requiere un avatar válido.', 'avatar');
    }
    if (avatar.zona !== this) {
      throw new ConflictError('AVATAR_FUERA_DE_ZONA', `El avatar debe estar ubicado en ${this.#nombre} para registrar un hallazgo.`);
    }
    const inscripcion = avatar.inscripciones.find((i) => i.tour.estado === EstadoTour.EN_VIVO)
      ?? avatar.inscripciones.find((i) => i.tour.paradas.some((p) => p.zona.idZona === this.#idZona));
    if (!inscripcion) {
      throw new ConflictError('NO_INSCRITO', 'El avatar no tiene una inscripción activa para registrar hallazgos.');
    }
    const hallazgo = Hallazgo.descubrir({
      idInscripcion: inscripcion.idInscripcion,
      idZona: this.#idZona,
      inscripcion,
      zona: this,
      puntosOtorgados,
    });
    inscripcion.agregarHallazgo(hallazgo);
    this.#hallazgos.add(hallazgo);
    if (hallazgo.puntosOtorgados > 0) {
      avatar.participante.sumarPuntos(hallazgo.puntosOtorgados);
    }
    return hallazgo;
  }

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
