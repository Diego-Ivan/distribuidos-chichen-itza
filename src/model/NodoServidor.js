import { Avatar } from './Avatar.js';
import { Tour } from './Tour.js';
import { EstadoConexion, EstadoNodo, assertEnum } from './enums.js';
import { ConflictError, ForbiddenError, ValidationError } from './errors.js';
import * as v from './validacion.js';

/**
 * NodoServidor: servidor distribuido geográficamente dentro de la red de RutaSagrada.
 *
 * Asociaciones del UML:
 * - "colabora" (reflexiva 1..* — 1..*): nodos pares con los que replica estado.
 * - "aloja" (1 — *): tours alojados en este nodo.
 * - "sincroniza" (1 — *): avatares cuya conexión y estado gestiona este nodo.
 */
export class NodoServidor {
  #idNodo;
  #region;
  #latenciaMs;
  #cargaPorcentaje;
  #estado;
  /** Asociación reflexiva "colabora". @type {Set<NodoServidor>} */
  #pares = new Set();
  /** Asociación "aloja" (1 — *). @type {Set<Tour>} */
  #tours = new Set();
  /** Asociación "sincroniza" (1 — *). @type {Set<Avatar>} */
  #avatares = new Set();
  /**
   * Réplica local de estados de avatares para consistencia eventual (idAvatar → instantánea).
   * Se converge aceptando sólo versiones mayores o iguales a la conocida (`versionEstado`).
   * @type {Map<string, { idAvatar: string, rol: string, estadoConexion: string, idZona: number | null, versionEstado: number, idNodoOrigen: string }>}
   */
  #estadosReplicados = new Map();

  /**
   * @param {{ idNodo: string, region: string, latenciaMs?: number, cargaPorcentaje?: number,
   *           estado?: string }} datos
   */
  constructor({
    idNodo,
    region,
    latenciaMs = 0,
    cargaPorcentaje = 0,
    estado = EstadoNodo.OPERATIVO,
  }) {
    this.#idNodo = v.texto(idNodo, 'idNodo', { max: 32 });
    this.#region = v.texto(region, 'region', { max: 80 });
    this.#latenciaMs = v.entero(latenciaMs, 'latenciaMs', { min: 0 });
    this.#cargaPorcentaje = v.entero(cargaPorcentaje, 'cargaPorcentaje', { min: 0, max: 100 });
    this.#estado = assertEnum(EstadoNodo, estado, 'estado');
  }

  get idNodo() { return this.#idNodo; }
  get region() { return this.#region; }
  get latenciaMs() { return this.#latenciaMs; }
  get cargaPorcentaje() { return this.#cargaPorcentaje; }
  get estado() { return this.#estado; }
  /** Copias defensivas de las asociaciones privadas. */
  get pares() { return [...this.#pares]; }
  get tours() { return [...this.#tours]; }
  get avatares() { return [...this.#avatares]; }
  get estadosReplicados() { return new Map(this.#estadosReplicados); }

  /**
   * Actualiza métricas y estado operativo del nodo con validación atómica.
   * @param {Partial<{ latenciaMs: number, cargaPorcentaje: number, estado: string }>} cambios
   */
  actualizarMetricas(cambios) {
    const nuevaLatencia = cambios.latenciaMs === undefined
      ? this.#latenciaMs : v.entero(cambios.latenciaMs, 'latenciaMs', { min: 0 });
    const nuevaCarga = cambios.cargaPorcentaje === undefined
      ? this.#cargaPorcentaje : v.entero(cambios.cargaPorcentaje, 'cargaPorcentaje', { min: 0, max: 100 });
    const nuevoEstado = cambios.estado === undefined
      ? this.#estado : assertEnum(EstadoNodo, cambios.estado, 'estado');

    this.#latenciaMs = nuevaLatencia;
    this.#cargaPorcentaje = nuevaCarga;
    this.#estado = nuevoEstado;
  }

  /**
   * Vincula un nodo par en la asociación reflexiva "colabora" (simétrica).
   * Impide que un nodo colabore consigo mismo (restricción SQL `id_nodo <> id_nodo_par`).
   * @param {NodoServidor} par
   */
  agregarPar(par) {
    if (!(par instanceof NodoServidor)) {
      throw new ValidationError('VALOR_INVALIDO', 'Se esperaba una instancia de NodoServidor.', 'par');
    }
    if (par === this || par.idNodo === this.#idNodo) {
      throw new ValidationError('AUTOCOLABORACION', 'Un nodo no puede colaborar consigo mismo.', 'par');
    }
    if (this.#pares.has(par)) return;
    this.#pares.add(par);
    par.agregarPar(this);
  }

  /**
   * Retira un nodo par manteniendo la simetría en ambos extremos.
   * @param {NodoServidor} par
   */
  quitarPar(par) {
    if (!this.#pares.delete(par)) return;
    par.quitarPar(this);
  }

  /**
   * Aloja un tour en este nodo (asociación "aloja" bidireccional con Tour).
   * @param {Tour} tour
   */
  alojarTour(tour) {
    if (!(tour instanceof Tour)) {
      throw new ValidationError('VALOR_INVALIDO', 'Se esperaba una instancia de Tour.', 'tour');
    }
    if (this.#estado === EstadoNodo.FUERA_DE_SERVICIO) {
      throw new ConflictError('NODO_FUERA_DE_SERVICIO', `El nodo ${this.#idNodo} está fuera de servicio.`);
    }
    if (this.#tours.has(tour)) return;
    this.#tours.add(tour);
    if (tour.nodo !== this) tour.asignarNodo(this);
  }

  /** @param {Tour} tour */
  retirarTour(tour) {
    if (!this.#tours.delete(tour)) return;
    if (tour.nodo === this) tour.asignarNodo(null);
  }

  /**
   * Vincula un avatar a este nodo en la asociación "sincroniza".
   * @param {Avatar} avatar
   */
  registrarAvatar(avatar) {
    if (!(avatar instanceof Avatar)) {
      throw new ValidationError('VALOR_INVALIDO', 'Se esperaba una instancia de Avatar.', 'avatar');
    }
    if (this.#avatares.has(avatar)) return;
    this.#avatares.add(avatar);
    if (avatar.nodo !== this) avatar.asignarNodo(this);
  }

  /** @param {Avatar} avatar */
  retirarAvatar(avatar) {
    if (!this.#avatares.delete(avatar)) return;
    if (avatar.nodo === this) avatar.asignarNodo(null);
  }

  /**
   * Captura la instantánea de estado actual de un avatar y la guarda si es más reciente.
   * @param {Avatar} avatar
   */
  #instantaneaDe(avatar) {
    return Object.freeze({
      idAvatar: avatar.idAvatar,
      rol: avatar.rol,
      estadoConexion: avatar.estadoConexion,
      idZona: avatar.zona?.idZona ?? null,
      versionEstado: avatar.versionEstado,
      idNodoOrigen: this.#idNodo,
    });
  }

  /**
   * Recibe una réplica de estado enviada por un nodo par.
   * Sólo aplica el cambio si su `versionEstado` es mayor o igual al conocido (convergencia monótona).
   * @param {{ idAvatar: string, rol: string, estadoConexion: string, idZona: number | null, versionEstado: number, idNodoOrigen: string }} instantanea
   */
  recibirReplica(instantanea) {
    if (this.#estado === EstadoNodo.FUERA_DE_SERVICIO) return false;
    const previa = this.#estadosReplicados.get(instantanea.idAvatar);
    if (previa && previa.versionEstado > instantanea.versionEstado) return false;
    this.#estadosReplicados.set(instantanea.idAvatar, Object.freeze({ ...instantanea }));
    return true;
  }

  /**
   * Operación +gestionarConexion(a : Avatar) : void del UML.
   * Valida que el nodo esté operativo y la cuenta activa, conecta al avatar si estaba
   * desconectado, lo vincula al nodo y registra su estado local.
   * @param {Avatar} avatar
   */
  gestionarConexion(avatar) {
    if (!(avatar instanceof Avatar)) {
      throw new ValidationError('VALOR_INVALIDO', 'Se esperaba una instancia de Avatar.', 'avatar');
    }
    if (this.#estado === EstadoNodo.FUERA_DE_SERVICIO) {
      throw new ConflictError('NODO_FUERA_DE_SERVICIO', `El nodo ${this.#idNodo} está fuera de servicio.`);
    }
    if (!avatar.participante.activo) {
      throw new ForbiddenError('CUENTA_INACTIVA', 'No se puede conectar una cuenta dada de baja.');
    }
    if (avatar.estadoConexion === EstadoConexion.DESCONECTADO) {
      avatar.conectar();
    }
    this.registrarAvatar(avatar);
    this.recibirReplica(this.#instantaneaDe(avatar));
  }

  /**
   * Operación +replicarEstado(a : Avatar) : void del UML.
   * Propaga el estado actual del avatar (conexión, rol, zona y versionEstado)
   * a este nodo y a todos los nodos pares operativos.
   * @param {Avatar} avatar
   */
  replicarEstado(avatar) {
    if (!(avatar instanceof Avatar)) {
      throw new ValidationError('VALOR_INVALIDO', 'Se esperaba una instancia de Avatar.', 'avatar');
    }
    if (this.#estado === EstadoNodo.FUERA_DE_SERVICIO) {
      throw new ConflictError('NODO_FUERA_DE_SERVICIO', `El nodo ${this.#idNodo} está fuera de servicio.`);
    }
    const instantanea = this.#instantaneaDe(avatar);
    this.recibirReplica(instantanea);
    for (const par of this.#pares) {
      if (par.estado !== EstadoNodo.FUERA_DE_SERVICIO) {
        par.recibirReplica(instantanea);
      }
    }
  }

  /**
   * Operación +sincronizarNodos() : void del UML.
   * Converge las réplicas de estado entre este nodo y todos sus nodos pares operativos
   * usando `versionEstado` (consistencia eventual).
   */
  sincronizarNodos() {
    if (this.#estado === EstadoNodo.FUERA_DE_SERVICIO) {
      throw new ConflictError('NODO_FUERA_DE_SERVICIO', `El nodo ${this.#idNodo} está fuera de servicio.`);
    }
    // 1. Actualiza la réplica local con el estado vigente de los avatares propios.
    for (const avatar of this.#avatares) {
      this.recibirReplica(this.#instantaneaDe(avatar));
    }
    // 2. Intercambio bidireccional (push/pull) con cada par operativo.
    for (const par of this.#pares) {
      if (par.estado === EstadoNodo.FUERA_DE_SERVICIO) continue;
      for (const instantanea of this.#estadosReplicados.values()) {
        par.recibirReplica(instantanea);
      }
      for (const instantanea of par.estadosReplicados.values()) {
        this.recibirReplica(instantanea);
      }
    }
  }

  /** @param {string} idAvatar */
  obtenerEstadoReplicado(idAvatar) {
    return this.#estadosReplicados.get(idAvatar) ?? null;
  }

  toJSON() {
    return {
      idNodo: this.#idNodo,
      region: this.#region,
      latenciaMs: this.#latenciaMs,
      cargaPorcentaje: this.#cargaPorcentaje,
      estado: this.#estado,
      pares: [...this.#pares].map((p) => p.idNodo),
      avataresSincronizados: this.#avatares.size,
      toursAlojados: this.#tours.size,
    };
  }
}
