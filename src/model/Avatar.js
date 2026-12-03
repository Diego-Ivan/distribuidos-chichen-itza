import { EstadoConexion, Rol, TipoParticipante, assertEnum } from './enums.js';
import { ConflictError, ForbiddenError, ValidationError } from './errors.js';
import * as v from './validacion.js';

/** Paleta del diseño (arena, terracota, jade) para el identificador cromático. */
const PALETA = Object.freeze(['#C8643B', '#2F6B5A', '#B08D57', '#8A5A2B']);

/**
 * Avatar: representación del participante dentro del recorrido.
 * Composición 1–1 con Participante ("posee"): no existe sin su dueño.
 */
export class Avatar {
  #idAvatar;
  #iniciales;
  #colorHex;
  #rol;
  #estadoConexion;
  #versionEstado;
  /** @type {import('./Participante.js').Participante} */
  #participante;
  /** Asociación "ubicado en" (0..1). @type {import('./ZonaGeografica.js').ZonaGeografica | null} */
  #zona = null;
  /** Asociación "sincroniza" (* — 1). @type {import('./NodoServidor.js').NodoServidor | null} */
  #nodo = null;
  /** Asociación "participa en" a través de la clase de asociación Inscripcion. */
  #inscripciones = new Set();
  /** Asociación "envía" (1 — *). @type {Set<import('./Mensaje.js').Mensaje>} */
  #mensajes = new Set();

  /**
   * @param {{ idAvatar: string, iniciales: string, colorHex: string, rol?: string,
   *           estadoConexion?: string, versionEstado?: number,
   *           participante: import('./Participante.js').Participante }} datos
   */
  constructor({
    idAvatar,
    iniciales,
    colorHex,
    rol = Rol.EXPLORADOR,
    estadoConexion = EstadoConexion.DESCONECTADO,
    versionEstado = 0,
    participante,
  }) {
    if (!participante) {
      throw new ValidationError('CAMPO_REQUERIDO', 'Un avatar debe pertenecer a un participante.', 'participante');
    }
    this.#idAvatar = v.uuid(idAvatar, 'idAvatar');
    this.#iniciales = v.texto(iniciales, 'iniciales', { max: 3 }).toUpperCase();
    this.#colorHex = v.colorHex(colorHex);
    this.#rol = assertEnum(Rol, rol, 'rol');
    this.#estadoConexion = assertEnum(EstadoConexion, estadoConexion, 'estadoConexion');
    this.#versionEstado = v.entero(versionEstado, 'versionEstado');
    this.#participante = participante;
  }

  /**
   * Construye el avatar inicial de un participante recién registrado.
   * @param {import('./Participante.js').Participante} participante
   */
  static crearPara(participante) {
    const iniciales = `${participante.nombre[0]}${participante.apellido[0]}`;
    const indice = [...participante.correo].reduce((suma, c) => suma + c.charCodeAt(0), 0) % PALETA.length;
    return new Avatar({
      idAvatar: crypto.randomUUID(),
      iniciales,
      colorHex: PALETA[indice],
      rol: participante.tipo === TipoParticipante.GUIA ? Rol.GUIA_PRINCIPAL : Rol.EXPLORADOR,
      participante,
    });
  }

  get idAvatar() { return this.#idAvatar; }
  get iniciales() { return this.#iniciales; }
  get colorHex() { return this.#colorHex; }
  get rol() { return this.#rol; }
  get estadoConexion() { return this.#estadoConexion; }
  get versionEstado() { return this.#versionEstado; }
  get participante() { return this.#participante; }
  get zona() { return this.#zona; }
  get nodo() { return this.#nodo; }
  /** Copias defensivas: las colecciones privadas sólo se modifican por los métodos de la clase. */
  get inscripciones() { return [...this.#inscripciones]; }
  get mensajes() { return [...this.#mensajes]; }

  /**
   * Asigna (o retira, con null) el nodo servidor que sincroniza este avatar,
   * manteniendo la consistencia en ambos extremos de la asociación "sincroniza".
   * @param {import('./NodoServidor.js').NodoServidor | null} nodo
   */
  asignarNodo(nodo) {
    if (this.#nodo === nodo) return;
    const anterior = this.#nodo;
    this.#nodo = nodo;
    anterior?.retirarAvatar(this);
    nodo?.registrarAvatar(this);
  }

  /**
   * Registra un mensaje enviado por este avatar (asociación "envía").
   * @param {import('./Mensaje.js').Mensaje} mensaje
   */
  agregarMensaje(mensaje) {
    if (!mensaje || mensaje.avatar !== this) {
      throw new ValidationError('ASOCIACION_INVALIDA', 'El mensaje pertenece a otro avatar.', 'mensaje');
    }
    this.#mensajes.add(mensaje);
  }

  esGuia() {
    return this.#rol === Rol.GUIA_PRINCIPAL || this.#rol === Rol.GUIA_ASISTENTE;
  }

  /** Cambia el rol (operación de GuiaDeTurista.asignarRol). @param {string} rol */
  cambiarRol(rol) {
    this.#rol = assertEnum(Rol, rol, 'rol');
    this.#versionEstado++;
  }

  /** Cambia el color hexadecimal del avatar (preferencia de perfil). @param {string} colorHex */
  cambiarColor(colorHex) {
    this.#colorHex = v.colorHex(colorHex);
    this.#versionEstado++;
  }

  conectar() {
    this.#estadoConexion = EstadoConexion.EN_LINEA;
    this.#versionEstado++;
  }

  desconectar() {
    this.#estadoConexion = EstadoConexion.DESCONECTADO;
    this.#zona = null;
    this.#versionEstado++;
  }

  /**
   * @param {import('./ZonaGeografica.js').ZonaGeografica} zona
   * @param {import('./Tour.js').Tour | null} tour
   */
  puedeAcceder(zona, tour = null) {
    return zona.permiteAcceso(this, tour);
  }

  /**
   * @param {import('./ZonaGeografica.js').ZonaGeografica} zona
   * @param {import('./Tour.js').Tour | null} tour
   */
  moverA(zona, tour = null) {
    if (this.#estadoConexion === EstadoConexion.DESCONECTADO) {
      throw new ConflictError('AVATAR_DESCONECTADO', 'El avatar debe estar conectado para moverse.');
    }
    if (!this.puedeAcceder(zona, tour)) {
      throw new ForbiddenError('ACCESO_DENEGADO', `Tu rol no permite entrar a ${zona.nombre}.`);
    }
    this.#zona = zona;
    this.#estadoConexion = EstadoConexion.EN_RECORRIDO;
    this.#versionEstado++;
  }

  /**
   * Registra la inscripción en este extremo de la asociación. La invoca Tour.inscribir().
   * @param {import('./Inscripcion.js').Inscripcion} inscripcion
   */
  agregarInscripcion(inscripcion) {
    if (inscripcion.avatar !== this) {
      throw new ValidationError('ASOCIACION_INVALIDA', 'La inscripción pertenece a otro avatar.', 'inscripcion');
    }
    this.#inscripciones.add(inscripcion);
  }

  /** @param {string} idTour */
  estaInscritoEn(idTour) {
    return [...this.#inscripciones].some((i) => i.tour.idTour === idTour);
  }

  toJSON() {
    return {
      idAvatar: this.#idAvatar,
      iniciales: this.#iniciales,
      colorHex: this.#colorHex,
      rol: this.#rol,
      estadoConexion: this.#estadoConexion,
    };
  }
}
