import { uuid, entero, fecha } from './validacion.js';
import { ConflictError } from './errors.js';

/**
 * Hallazgo: una Inscripcion "obtiene" * hallazgos; cada uno "se descubre en" una Zona.
 * PK entera asignada por D1.
 */
export class Hallazgo {
  #idHallazgo;
  #idInscripcion;    // asociación -> Inscripcion (UUID)
  #idZona;           // asociación -> ZonaGeografica (entero)
  /** @type {import('./Inscripcion.js').Inscripcion | null} */
  #inscripcion;
  /** @type {import('./ZonaGeografica.js').ZonaGeografica | null} */
  #zona;
  #fecha;
  #puntosOtorgados;  // dominio: entero >= 0

  constructor({
    idHallazgo = null,
    idInscripcion,
    idZona,
    inscripcion = null,
    zona = null,
    fecha: f = new Date(),
    puntosOtorgados = 0,
  }) {
    this.#idHallazgo = idHallazgo === null ? null : entero(idHallazgo, 'idHallazgo', { min: 1 });
    this.#idInscripcion = uuid(inscripcion ? inscripcion.idInscripcion : idInscripcion, 'idInscripcion');
    this.#idZona = entero(zona ? zona.idZona : idZona, 'idZona', { min: 1 });
    this.#inscripcion = inscripcion;
    this.#zona = zona;
    this.#fecha = fecha(f, 'fecha');
    this.#puntosOtorgados = entero(puntosOtorgados, 'puntosOtorgados', { min: 0 });
  }

  static descubrir({ idInscripcion, idZona, inscripcion = null, zona = null, puntosOtorgados = 0 }) {
    return new this({ idInscripcion, idZona, inscripcion, zona, puntosOtorgados });
  }

  get idHallazgo() { return this.#idHallazgo; }
  get idInscripcion() { return this.#idInscripcion; }
  get idZona() { return this.#idZona; }
  get inscripcion() { return this.#inscripcion; }
  get zona() { return this.#zona; }
  get fecha() { return new Date(this.#fecha.getTime()); }
  get puntosOtorgados() { return this.#puntosOtorgados; }

  asignarId(id) {
    if (this.#idHallazgo !== null)
      throw new ConflictError('PK_YA_ASIGNADA', 'El hallazgo ya tiene identificador.');
    this.#idHallazgo = entero(id, 'idHallazgo', { min: 1 });
  }

  toJSON() {
    return { idHallazgo: this.#idHallazgo, idInscripcion: this.#idInscripcion,
             idZona: this.#idZona, fecha: this.#fecha.toISOString(),
             puntosOtorgados: this.#puntosOtorgados };
  }
}
