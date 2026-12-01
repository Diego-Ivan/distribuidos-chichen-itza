import { uuid, entero } from './validacion.js';
import { ValidationError } from './errors.js';
import { Valoracion } from './Valoracion.js';
import { Hallazgo } from './Hallazgo.js';

/**
 * EstadisticaRecorrido: vista derivada de la actividad de un participante.
 * Se construye a partir de sus hallazgos y valoraciones para alimentar los
 * tableros de reputación y estadísticas. La reputación (nivel/puntos) ya reside
 * en Participante; aquí se calcula la valoración promedio y los agregados.
 */
export class EstadisticaRecorrido {
  #idParticipante;
  #toursCompletados;
  #minutosExplorados;
  #hallazgos;     // colección privada
  #valoraciones;  // colección privada

  constructor({ idParticipante, toursCompletados = 0, minutosExplorados = 0 }) {
    this.#idParticipante = uuid(idParticipante, 'idParticipante');
    this.#toursCompletados = entero(toursCompletados, 'toursCompletados', { min: 0 });
    this.#minutosExplorados = entero(minutosExplorados, 'minutosExplorados', { min: 0 });
    this.#hallazgos = [];
    this.#valoraciones = [];
  }

  get idParticipante() { return this.#idParticipante; }
  get toursCompletados() { return this.#toursCompletados; }
  get horasExploradas() { return Number((this.#minutosExplorados / 60).toFixed(1)); }
  get totalHallazgos() { return this.#hallazgos.length; }
  get totalResenas() { return this.#valoraciones.length; }
  get hallazgos() { return [...this.#hallazgos]; }      // copia defensiva
  get valoraciones() { return [...this.#valoraciones]; }

  /** Atributo derivado: promedio de las valoraciones (0 si no hay). */
  get valoracionPromedio() {
    if (this.#valoraciones.length === 0) return 0;
    const suma = this.#valoraciones.reduce((acc, v) => acc + v.puntuacion, 0);
    return Number((suma / this.#valoraciones.length).toFixed(2));
  }

  registrarHallazgo(h) {
    if (!(h instanceof Hallazgo))
      throw new ValidationError('TIPO_INVALIDO', 'Se esperaba una instancia de Hallazgo.', 'hallazgo');
    this.#hallazgos.push(h);
  }
  agregarValoracion(val) {
    if (!(val instanceof Valoracion))
      throw new ValidationError('TIPO_INVALIDO', 'Se esperaba una instancia de Valoracion.', 'valoracion');
    this.#valoraciones.push(val);
  }
  completarTour(minutos) {
    this.#minutosExplorados += entero(minutos, 'minutos', { min: 0 });
    this.#toursCompletados += 1;
  }

  toJSON() {
    return { idParticipante: this.#idParticipante, toursCompletados: this.#toursCompletados,
             horasExploradas: this.horasExploradas, totalHallazgos: this.totalHallazgos,
             totalResenas: this.totalResenas, valoracionPromedio: this.valoracionPromedio };
  }
}
