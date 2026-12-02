import { Avatar } from './Avatar.js';
import { NodoServidor } from './NodoServidor.js';
import { ParadaRuta } from './ParadaRuta.js';
import { Participante } from './Participante.js';
import { Tour } from './Tour.js';
import { ZonaGeografica } from './ZonaGeografica.js';
import { Rol, TipoParticipante } from './enums.js';
import { ConflictError, ForbiddenError, ValidationError } from './errors.js';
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
   * @param {Tour} tour
   */
  agregarTour(tour) {
    if (!(tour instanceof Tour)) {
      throw new ValidationError('VALOR_INVALIDO', 'Se esperaba una instancia de Tour.', 'tour');
    }
    if (this.#tours.has(tour)) return;
    this.#tours.add(tour);
    if (tour.guia !== this) tour.asignarGuia(this);
  }

  /** @param {Tour} tour */
  quitarTour(tour) {
    if (!this.#tours.delete(tour)) return;
    if (tour.guia === this) tour.asignarGuia(null);
  }

  #exigirPermisoGuia() {
    if (!this.activo) {
      throw new ForbiddenError('CUENTA_INACTIVA', 'Tu cuenta fue dada de baja.');
    }
    if (!this.avatar?.esGuia()) {
      throw new ForbiddenError('ROL_INSUFICIENTE', 'Esta operación requiere un rol de guía.');
    }
  }

  /**
   * Operación +crearTour() : Tour del UML.
   * Crea un tour, lo asigna a este guía y opcionalmente configura sus paradas y nodo servidor.
   * @param {Omit<ConstructorParameters<typeof Tour>[0], 'idTour'> & {
   *   idTour?: string, zonas?: ZonaGeografica[], nodo?: NodoServidor | null }} datos
   */
  crearTour({ zonas = [], nodo = null, ...datos }) {
    this.#exigirPermisoGuia();
    const tour = new Tour({
      ...datos,
      idTour: datos.idTour ?? crypto.randomUUID(),
    });
    zonas.forEach((zona, indice) => {
      tour.agregarParada(new ParadaRuta({ orden: indice + 1, zona }));
    });
    this.agregarTour(tour);
    if (nodo !== null) {
      if (!(nodo instanceof NodoServidor)) {
        throw new ValidationError('VALOR_INVALIDO', 'Se esperaba una instancia de NodoServidor.', 'nodo');
      }
      nodo.alojarTour(tour);
    }
    return tour;
  }

  /**
   * Operación +supervisar(t : Tour) : void del UML.
   * Verifica que el guía tenga autoridad sobre el tour (es quien lo dirige o es guía principal)
   * y permite actualizar su estado operativo (p. ej. iniciar o concluir el recorrido).
   * @param {Tour} tour
   * @param {{ estado?: string }} [acciones]
   */
  supervisar(tour, acciones = {}) {
    this.#exigirPermisoGuia();
    if (!(tour instanceof Tour)) {
      throw new ValidationError('VALOR_INVALIDO', 'Se esperaba una instancia de Tour.', 'tour');
    }
    const esPrincipal = this.avatar?.rol === Rol.GUIA_PRINCIPAL;
    if (tour.guia !== this && !esPrincipal) {
      throw new ForbiddenError('NO_ES_GUIA_DEL_TOUR', 'Sólo el guía asignado o un guía principal puede supervisar este tour.');
    }
    if (acciones.estado !== undefined) {
      tour.cambiarEstado(acciones.estado);
    }
  }

  /**
   * Operación +configurarZona(z : ZonaGeografica) : void del UML.
   * Actualiza los permisos, capacidad y estado operativo de una zona geográfica.
   * @param {ZonaGeografica} zona
   * @param {Parameters<ZonaGeografica['configurar']>[0]} cambios
   */
  configurarZona(zona, cambios = {}) {
    this.#exigirPermisoGuia();
    if (!(zona instanceof ZonaGeografica)) {
      throw new ValidationError('VALOR_INVALIDO', 'Se esperaba una instancia de ZonaGeografica.', 'zona');
    }
    zona.configurar(cambios);
  }

  /**
   * Operación +asignarRol(a : Avatar, r : Rol) : void del UML.
   * Control de acceso basado en roles: sólo un guía principal puede otorgar roles de guía.
   * @param {Avatar} avatar
   * @param {string} rol
   */
  asignarRol(avatar, rol) {
    this.#exigirPermisoGuia();
    if (!(avatar instanceof Avatar)) {
      throw new ValidationError('VALOR_INVALIDO', 'Se esperaba una instancia de Avatar.', 'avatar');
    }
    const otorgaRolDeGuia = rol === Rol.GUIA_PRINCIPAL || rol === Rol.GUIA_ASISTENTE;
    if (otorgaRolDeGuia && this.avatar?.rol !== Rol.GUIA_PRINCIPAL) {
      throw new ForbiddenError('ROL_INSUFICIENTE', 'Sólo un guía principal puede otorgar roles de guía.');
    }
    avatar.cambiarRol(rol);
  }

  /**
   * Operación +gestionarParticipante(p : Participante) : void del UML.
   * Permite modificar los datos de un participante o darlo de baja lógica.
   * @param {Participante} participante
   * @param {(Parameters<Participante['modificar']>[0] & { darDeBaja?: boolean }) | undefined} cambios
   */
  gestionarParticipante(participante, cambios = {}) {
    this.#exigirPermisoGuia();
    if (!(participante instanceof Participante)) {
      throw new ValidationError('VALOR_INVALIDO', 'Se esperaba una instancia de Participante.', 'participante');
    }
    if (cambios.darDeBaja) {
      if (participante === this) {
        throw new ConflictError('AUTO_BAJA_PROHIBIDA', 'Un guía no puede darse de baja a sí mismo desde la gestión.');
      }
      participante.darDeBaja();
      return;
    }
    const { darDeBaja: _, ...datos } = cambios;
    if (Object.keys(datos).length > 0) {
      participante.modificar(datos);
    }
  }

  /**
   * Operación +consultarRed() : List<NodoServidor> del UML.
   * Sin argumentos, recorre el grafo conectado de nodos pares a partir del nodo del guía.
   * También acepta una colección explícita de nodos provenientes del repositorio.
   * @param {NodoServidor[]} [nodos]
   * @returns {NodoServidor[]}
   */
  consultarRed(nodos) {
    this.#exigirPermisoGuia();
    if (nodos !== undefined) {
      if (!Array.isArray(nodos) || nodos.some((n) => !(n instanceof NodoServidor))) {
        throw new ValidationError('VALOR_INVALIDO', 'Se esperaba una lista de instancias de NodoServidor.', 'nodos');
      }
      return [...nodos];
    }
    const inicio = this.avatar?.nodo;
    if (!inicio) return [];
    const visitados = new Set();
    const cola = [inicio];
    while (cola.length > 0) {
      const actual = /** @type {NodoServidor} */ (cola.shift());
      if (visitados.has(actual)) continue;
      visitados.add(actual);
      for (const par of actual.pares) {
        if (!visitados.has(par)) cola.push(par);
      }
    }
    return [...visitados];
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
