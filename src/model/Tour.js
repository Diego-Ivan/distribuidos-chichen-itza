import { Inscripcion } from './Inscripcion.js';
import { ParadaRuta } from './ParadaRuta.js';
import { CategoriaTour, EstadoTour, Idioma, ModalidadTour, assertEnum } from './enums.js';
import { ConflictError, ForbiddenError, ValidationError } from './errors.js';
import * as v from './validacion.js';

/**
 * Tour: recorrido virtual con una ruta ordenada de paradas, un cupo y,
 * opcionalmente, un guía que lo dirige.
 */
export class Tour {
  #idTour;
  #codigo;
  #titulo;
  #descripcion;
  #categoria;
  #fechaHora;
  #duracionMin;
  #capacidad;
  #nombreGrupo;
  #idiomaBase;
  #estado;
  /** Asociación "dirige" (0..1). @type {import('./GuiaDeTurista.js').GuiaDeTurista | null} */
  #guia = null;
  /** Asociación "aloja" (* — 1). @type {import('./NodoServidor.js').NodoServidor | null} */
  #nodo = null;
  /** Composición "define ruta" (1..*), ordenada por `orden`. @type {ParadaRuta[]} */
  #paradas = [];
  /** Inscripciones registradas antes de cargar el objeto (las cuenta la capa de datos). */
  #inscritosPrevios;
  /** Inscripciones creadas en esta instancia. @type {Set<Inscripcion>} */
  #inscripciones = new Set();
  /** Asociación "contiene" (1 — *). @type {Set<import('./Mensaje.js').Mensaje>} */
  #mensajes = new Set();
  /** Asociación "recibe" (1 — *). @type {Set<import('./Valoracion.js').Valoracion>} */
  #valoraciones = new Set();

  /**
   * @param {{ idTour: string, codigo: string, titulo: string, descripcion?: string,
   *           categoria: string, fechaHora: Date | string, duracionMin: number,
   *           capacidad: number, nombreGrupo: string, idiomaBase?: string,
   *           estado?: string, inscritos?: number }} datos
   */
  constructor({
    idTour,
    codigo,
    titulo,
    descripcion = '',
    categoria,
    fechaHora,
    duracionMin,
    capacidad,
    nombreGrupo,
    idiomaBase = Idioma.ES,
    estado = EstadoTour.PROXIMO,
    inscritos = 0,
  }) {
    this.#idTour = v.uuid(idTour, 'idTour');
    this.#codigo = v.texto(codigo, 'codigo', { max: 20 });
    this.#titulo = v.texto(titulo, 'titulo', { max: 120 });
    this.#descripcion = typeof descripcion === 'string' ? descripcion.trim() : '';
    this.#categoria = assertEnum(CategoriaTour, categoria, 'categoria');
    this.#fechaHora = v.fecha(fechaHora, 'fechaHora');
    this.#duracionMin = v.entero(duracionMin, 'duracionMin', { min: 1, max: 24 * 60 });
    this.#capacidad = v.entero(capacidad, 'capacidad', { min: 1 });
    this.#nombreGrupo = v.texto(nombreGrupo, 'nombreGrupo', { max: 60 });
    this.#idiomaBase = assertEnum(Idioma, idiomaBase, 'idiomaBase');
    this.#estado = assertEnum(EstadoTour, estado, 'estado');
    this.#inscritosPrevios = v.entero(inscritos, 'inscritos');
    if (this.#inscritosPrevios > this.#capacidad) {
      throw new ValidationError('CUPO_EXCEDIDO', 'Las inscripciones no pueden superar la capacidad.', 'inscritos');
    }
  }

  get idTour() { return this.#idTour; }
  get codigo() { return this.#codigo; }
  get titulo() { return this.#titulo; }
  get descripcion() { return this.#descripcion; }
  get categoria() { return this.#categoria; }
  get fechaHora() { return new Date(this.#fechaHora.getTime()); }
  get duracionMin() { return this.#duracionMin; }
  get capacidad() { return this.#capacidad; }
  get nombreGrupo() { return this.#nombreGrupo; }
  get idiomaBase() { return this.#idiomaBase; }
  get estado() { return this.#estado; }
  get guia() { return this.#guia; }
  get nodo() { return this.#nodo; }
  get paradas() { return [...this.#paradas]; }
  get inscritos() { return this.#inscritosPrevios + this.#inscripciones.size; }
  get mensajes() { return [...this.#mensajes]; }
  get valoraciones() { return [...this.#valoraciones]; }

  /**
   * Atributo derivado /progresoPorcentaje: avance temporal del tour.
   * @param {Date} [ahora]
   */
  progresoPorcentaje(ahora = new Date()) {
    if (this.#estado === EstadoTour.COMPLETADO) return 100;
    if (this.#estado === EstadoTour.PROXIMO) return 0;
    const transcurrido = (ahora.getTime() - this.#fechaHora.getTime()) / 60000;
    return Math.max(0, Math.min(100, Math.round((transcurrido / this.#duracionMin) * 100)));
  }

  /**
   * Asigna (o retira, con null) el guía que dirige el tour, manteniendo
   * la consistencia en ambos extremos de la asociación.
   * @param {import('./GuiaDeTurista.js').GuiaDeTurista | null} guia
   */
  asignarGuia(guia) {
    if (this.#guia === guia) return;
    const anterior = this.#guia;
    this.#guia = guia;
    anterior?.quitarTour(this);
    guia?.agregarTour(this);
  }

  /**
   * Asigna (o retira, con null) el nodo servidor que aloja este tour,
   * manteniendo la consistencia en ambos extremos de la asociación "aloja".
   * @param {import('./NodoServidor.js').NodoServidor | null} nodo
   */
  asignarNodo(nodo) {
    if (this.#nodo === nodo) return;
    const anterior = this.#nodo;
    this.#nodo = nodo;
    anterior?.retirarTour(this);
    nodo?.alojarTour(this);
  }

  /**
   * Cambia el estado del tour (PROXIMO → EN_VIVO → COMPLETADO).
   * @param {string} nuevoEstado
   */
  cambiarEstado(nuevoEstado) {
    this.#estado = assertEnum(EstadoTour, nuevoEstado, 'estado');
  }

  /**
   * Registra un mensaje dentro de este tour (asociación "contiene").
   * @param {import('./Mensaje.js').Mensaje} mensaje
   */
  agregarMensaje(mensaje) {
    if (!mensaje || mensaje.tour !== this) {
      throw new ValidationError('ASOCIACION_INVALIDA', 'El mensaje pertenece a otro tour.', 'mensaje');
    }
    this.#mensajes.add(mensaje);
  }

  /**
   * Registra una valoración recibida por este tour (asociación "recibe").
   * @param {import('./Valoracion.js').Valoracion} valoracion
   */
  agregarValoracion(valoracion) {
    if (!valoracion || valoracion.idTour !== this.#idTour) {
      throw new ValidationError('ASOCIACION_INVALIDA', 'La valoración pertenece a otro tour.', 'valoracion');
    }
    this.#valoraciones.add(valoracion);
  }

  /** @param {ParadaRuta} parada */
  agregarParada(parada) {
    if (!(parada instanceof ParadaRuta)) {
      throw new ValidationError('VALOR_INVALIDO', 'Se esperaba una ParadaRuta.', 'parada');
    }
    if (this.#paradas.some((p) => p.orden === parada.orden)) {
      throw new ConflictError('ORDEN_DUPLICADO', `Ya existe una parada con orden ${parada.orden}.`, 'orden');
    }
    this.#paradas.push(parada);
    this.#paradas.sort((a, b) => a.orden - b.orden);
  }

  lugaresDisponibles() {
    return this.#capacidad - this.inscritos;
  }

  /**
   * Inscribe un avatar al tour (operación inscribir() del UML) aplicando las
   * reglas de negocio. Devuelve la Inscripcion creada, ya vinculada en ambos extremos.
   *
   * @param {import('./Avatar.js').Avatar} avatar
   * @param {string} idioma
   * @param {string} modalidad
   * @param {{ recordatorioActivo?: boolean }} [opciones]
   */
  inscribir(avatar, idioma, modalidad, { recordatorioActivo = true } = {}) {
    assertEnum(Idioma, idioma, 'idioma');
    assertEnum(ModalidadTour, modalidad, 'modalidad');

    if (!avatar.participante.activo) {
      throw new ForbiddenError('CUENTA_INACTIVA', 'Tu cuenta fue dada de baja.');
    }
    if (this.#estado === EstadoTour.COMPLETADO) {
      throw new ConflictError('TOUR_COMPLETADO', 'Este tour ya concluyó.');
    }
    if (this.#guia && this.#guia.idParticipante === avatar.participante.idParticipante) {
      throw new ConflictError('GUIA_DEL_TOUR', 'No puedes inscribirte a un tour que diriges.');
    }
    if (modalidad === ModalidadTour.CON_GUIA && !this.#guia) {
      throw new ValidationError(
        'MODALIDAD_SIN_GUIA',
        'Este tour no tiene guía asignado; elige la modalidad sin guía.',
        'modalidad',
      );
    }
    if (avatar.estaInscritoEn(this.#idTour)) {
      throw new ConflictError('YA_INSCRITO', 'Ya estás inscrito en este tour.');
    }
    if (this.lugaresDisponibles() <= 0) {
      throw new ConflictError('TOUR_LLENO', 'Ya no hay lugares disponibles en este tour.');
    }

    const inscripcion = new Inscripcion({
      idInscripcion: crypto.randomUUID(),
      avatar,
      tour: this,
      idioma,
      modalidad,
      recordatorioActivo,
    });
    this.#inscripciones.add(inscripcion);
    avatar.agregarInscripcion(inscripcion);
    return inscripcion;
  }

  /** Operación obtenerEstadisticas() del UML. */
  obtenerEstadisticas() {
    const ocupacion = Math.round((this.inscritos / this.#capacidad) * 100);
    return `${this.inscritos}/${this.#capacidad} inscritos (${ocupacion}% de ocupación), ` +
      `${this.#paradas.length} paradas, ${this.#duracionMin} min.`;
  }

  /** Vista compacta usada al anidar el tour dentro de otras respuestas. */
  resumen() {
    return {
      idTour: this.#idTour,
      codigo: this.#codigo,
      titulo: this.#titulo,
      categoria: this.#categoria,
      fechaHora: this.#fechaHora.toISOString(),
      duracionMin: this.#duracionMin,
      estado: this.#estado,
    };
  }

  toJSON() {
    const guia = this.#guia;
    return {
      ...this.resumen(),
      descripcion: this.#descripcion,
      capacidad: this.#capacidad,
      nombreGrupo: this.#nombreGrupo,
      idiomaBase: this.#idiomaBase,
      inscritos: this.inscritos,
      lugaresDisponibles: this.lugaresDisponibles(),
      progresoPorcentaje: this.progresoPorcentaje(),
      guia: guia
        ? {
            idParticipante: guia.idParticipante,
            nombre: guia.nombreCompleto,
            iniciales: guia.avatar?.iniciales ?? `${guia.nombre[0]}${guia.apellido[0]}`,
            especialidad: guia.especialidad,
            calificacionPromedio: guia.calificacionPromedio,
          }
        : null,
      paradas: this.#paradas.map((p) => p.toJSON()),
    };
  }
}
