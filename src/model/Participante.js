import { Avatar } from './Avatar.js';
import { Valoracion } from './Valoracion.js';
import { Idioma, TipoParticipante, assertEnum } from './enums.js';
import { ConflictError, ValidationError } from './errors.js';
import * as v from './validacion.js';

const ZONA_HORARIA_DEFECTO = 'America/Mexico_City';

/**
 * Participante: cuenta de usuario de RutaSagrada.
 * Los atributos son privados (#) tal como indica el diagrama (-atributo);
 * se exponen sólo mediante getters y se modifican con operaciones que validan.
 */
export class Participante {
  #idParticipante;
  #nombre;
  #apellido;
  #correo;
  #idioma;
  #zonaHoraria;
  #nivel;
  #puntos;
  #subtitulosActivos;
  #descripcionImagenes;
  #version;
  #activo;
  /** Composición "posee" 1–1. @type {Avatar | null} */
  #avatar = null;
  /** Asociación "emite" (1 — *). @type {Set<Valoracion>} */
  #valoraciones = new Set();

  /**
   * @param {{ idParticipante: string, nombre: string, apellido: string, correo: string,
   *           idioma?: string, zonaHoraria?: string, nivel?: number, puntos?: number,
   *           subtitulosActivos?: boolean, descripcionImagenes?: boolean,
   *           version?: number, activo?: boolean }} datos
   */
  constructor({
    idParticipante,
    nombre,
    apellido,
    correo,
    idioma = Idioma.ES,
    zonaHoraria = ZONA_HORARIA_DEFECTO,
    nivel = 1,
    puntos = 0,
    subtitulosActivos = false,
    descripcionImagenes = false,
    version = 1,
    activo = true,
  }) {
    this.#idParticipante = v.uuid(idParticipante, 'idParticipante');
    this.#nombre = v.texto(nombre, 'nombre', { max: 60 });
    this.#apellido = v.texto(apellido, 'apellido', { max: 60 });
    this.#correo = v.correo(correo);
    this.#idioma = assertEnum(Idioma, idioma, 'idioma');
    this.#zonaHoraria = v.zonaHoraria(zonaHoraria);
    this.#nivel = v.entero(nivel, 'nivel', { min: 1 });
    this.#puntos = v.entero(puntos, 'puntos');
    this.#subtitulosActivos = v.booleano(subtitulosActivos, 'subtitulosActivos');
    this.#descripcionImagenes = v.booleano(descripcionImagenes, 'descripcionImagenes');
    this.#version = v.entero(version, 'version', { min: 1 });
    this.#activo = v.booleano(activo, 'activo');
  }

  /**
   * Alta de un participante nuevo (operación registrar() del UML).
   * Genera la llave primaria y crea el avatar que le pertenece por composición.
   * @param {{ nombre: string, apellido: string, correo: string, idioma?: string, zonaHoraria?: string }} datos
   */
  static registrar(datos) {
    const participante = new this({
      idioma: Idioma.ES,
      zonaHoraria: ZONA_HORARIA_DEFECTO,
      ...datos,
      idParticipante: crypto.randomUUID(),
    });
    participante.asignarAvatar(Avatar.crearPara(participante));
    return participante;
  }

  get idParticipante() { return this.#idParticipante; }
  get nombre() { return this.#nombre; }
  get apellido() { return this.#apellido; }
  get nombreCompleto() { return `${this.#nombre} ${this.#apellido}`; }
  get correo() { return this.#correo; }
  get idioma() { return this.#idioma; }
  get zonaHoraria() { return this.#zonaHoraria; }
  get nivel() { return this.#nivel; }
  get puntos() { return this.#puntos; }
  get subtitulosActivos() { return this.#subtitulosActivos; }
  get descripcionImagenes() { return this.#descripcionImagenes; }
  get version() { return this.#version; }
  get activo() { return this.#activo; }
  get avatar() { return this.#avatar; }
  get valoraciones() { return [...this.#valoraciones]; }
  /** Atributo derivado (/hallazgos): total de hallazgos obtenidos en sus inscripciones. */
  get hallazgos() {
    if (!this.#avatar) return 0;
    return this.#avatar.inscripciones.reduce((total, ins) => total + ins.hallazgos.length, 0);
  }
  /** Discriminador de la jerarquía; GuiaDeTurista lo redefine. */
  get tipo() { return TipoParticipante.PARTICIPANTE; }

  /**
   * Registra una valoración emitida por este participante (asociación "emite").
   * @param {Valoracion} valoracion
   */
  agregarValoracion(valoracion) {
    if (!(valoracion instanceof Valoracion) || valoracion.idParticipante !== this.#idParticipante) {
      throw new ValidationError('ASOCIACION_INVALIDA', 'La valoración pertenece a otro participante.', 'valoracion');
    }
    this.#valoraciones.add(valoracion);
  }

  /**
   * Suma puntos de experiencia y recalcula el nivel (1000 puntos por nivel, mínimo 1).
   * @param {number} puntos
   */
  sumarPuntos(puntos) {
    const ganados = v.entero(puntos, 'puntos', { min: 0 });
    if (ganados === 0) return;
    this.#puntos += ganados;
    const nivelCalculado = Math.floor(this.#puntos / 1000) + 1;
    if (nivelCalculado > this.#nivel) this.#nivel = nivelCalculado;
    this.#version++;
  }

  /**
   * Vincula el avatar compuesto. Sólo puede hacerse una vez y con un avatar
   * que apunte a este mismo participante (integridad de la composición).
   * @param {Avatar} avatar
   */
  asignarAvatar(avatar) {
    if (!(avatar instanceof Avatar) || avatar.participante !== this) {
      throw new ValidationError('ASOCIACION_INVALIDA', 'El avatar no pertenece a este participante.', 'avatar');
    }
    if (this.#avatar && this.#avatar !== avatar) {
      throw new ConflictError('AVATAR_YA_ASIGNADO', 'El participante ya tiene un avatar.', 'avatar');
    }
    this.#avatar = avatar;
  }

  /**
   * Modificación de datos personales y preferencias (operación modificar()).
   * Incrementa `version` para la replicación con consistencia eventual.
   * @param {Partial<{ nombre: string, apellido: string, idioma: string, zonaHoraria: string,
   *                   subtitulosActivos: boolean, descripcionImagenes: boolean }>} cambios
   */
  modificar(cambios) {
    // Se valida todo antes de asignar, para no dejar el objeto a medio modificar.
    const nuevo = {
      nombre: cambios.nombre === undefined ? this.#nombre : v.texto(cambios.nombre, 'nombre', { max: 60 }),
      apellido: cambios.apellido === undefined ? this.#apellido : v.texto(cambios.apellido, 'apellido', { max: 60 }),
      idioma: cambios.idioma === undefined ? this.#idioma : assertEnum(Idioma, cambios.idioma, 'idioma'),
      zonaHoraria: cambios.zonaHoraria === undefined ? this.#zonaHoraria : v.zonaHoraria(cambios.zonaHoraria),
      subtitulosActivos: cambios.subtitulosActivos === undefined
        ? this.#subtitulosActivos : v.booleano(cambios.subtitulosActivos, 'subtitulosActivos'),
      descripcionImagenes: cambios.descripcionImagenes === undefined
        ? this.#descripcionImagenes : v.booleano(cambios.descripcionImagenes, 'descripcionImagenes'),
    };
    this.#nombre = nuevo.nombre;
    this.#apellido = nuevo.apellido;
    this.#idioma = nuevo.idioma;
    this.#zonaHoraria = nuevo.zonaHoraria;
    this.#subtitulosActivos = nuevo.subtitulosActivos;
    this.#descripcionImagenes = nuevo.descripcionImagenes;
    this.#version++;
    return true;
  }

  /** Baja lógica (operación darDeBaja()). */
  darDeBaja() {
    if (!this.#activo) {
      throw new ConflictError('YA_DADO_DE_BAJA', 'El participante ya fue dado de baja.');
    }
    this.#activo = false;
    this.#version++;
    return true;
  }

  /** Consulta (operación consultar()): vista pública, nunca incluye credenciales. */
  consultar() {
    return this.toJSON();
  }

  toJSON() {
    return {
      idParticipante: this.#idParticipante,
      tipo: this.tipo,
      nombre: this.#nombre,
      apellido: this.#apellido,
      correo: this.#correo,
      idioma: this.#idioma,
      zonaHoraria: this.#zonaHoraria,
      nivel: this.#nivel,
      puntos: this.#puntos,
      subtitulosActivos: this.#subtitulosActivos,
      descripcionImagenes: this.#descripcionImagenes,
      avatar: this.#avatar ? this.#avatar.toJSON() : null,
    };
  }
}
