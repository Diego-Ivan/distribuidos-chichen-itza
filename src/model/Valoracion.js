import { uuid, entero } from './validacion.js';
import { ConflictError } from './errors.js';

/**
 * Valoracion: clase de asociación Participante *—* Tour ("emite" / "recibe").
 * Un participante emite una valoración por tour, con puntuación 1..5.
 * La unicidad (participante, tour) se refuerza en D1 con UNIQUE.
 */
export class Valoracion {
  #idValoracion;    // PK entera asignada por D1 (null hasta persistir)
  #idParticipante;  // asociación -> Participante (UUID)
  #idTour;          // asociación -> Tour (UUID)
  /** @type {import('./Participante.js').Participante | null} */
  #participante;
  /** @type {import('./Tour.js').Tour | null} */
  #tour;
  #puntuacion;      // dominio: entero 1..5

  constructor({ idValoracion = null, idParticipante, idTour, participante = null, tour = null, puntuacion }) {
    this.#idValoracion = idValoracion === null ? null : entero(idValoracion, 'idValoracion', { min: 1 });
    this.#idParticipante = uuid(participante ? participante.idParticipante : idParticipante, 'idParticipante');
    this.#idTour = uuid(tour ? tour.idTour : idTour, 'idTour');
    this.#participante = participante;
    this.#tour = tour;
    this.#puntuacion = entero(puntuacion, 'puntuacion', { min: 1, max: 5 });
  }

  /** Alta de una valoración nueva; D1 asigna la PK al insertar. */
  static emitir({ idParticipante, idTour, participante = null, tour = null, puntuacion }) {
    const valoracion = new this({ idParticipante, idTour, participante, tour, puntuacion });
    participante?.agregarValoracion(valoracion);
    tour?.agregarValoracion(valoracion);
    return valoracion;
  }

  get idValoracion() { return this.#idValoracion; }
  get idParticipante() { return this.#idParticipante; }
  get idTour() { return this.#idTour; }
  get participante() { return this.#participante; }
  get tour() { return this.#tour; }
  get puntuacion() { return this.#puntuacion; }

  /** El repositorio fija la PK devuelta por D1 una sola vez. */
  asignarId(id) {
    if (this.#idValoracion !== null)
      throw new ConflictError('PK_YA_ASIGNADA', 'La valoración ya tiene identificador.');
    this.#idValoracion = entero(id, 'idValoracion', { min: 1 });
  }

  toJSON() {
    return { idValoracion: this.#idValoracion, idParticipante: this.#idParticipante,
             idTour: this.#idTour, puntuacion: this.#puntuacion };
  }
}
