/**
 * Conversión entre filas de D1 y objetos del dominio.
 * Los objetos se reconstruyen a través de sus constructores, de modo que
 * cualquier fila que viole una restricción se detecta también en esta capa.
 */
import { Avatar } from '../model/Avatar.js';
import { GuiaDeTurista } from '../model/GuiaDeTurista.js';
import { Participante } from '../model/Participante.js';
import { Tour } from '../model/Tour.js';
import { TipoParticipante } from '../model/enums.js';

/**
 * Fragmento SELECT con las columnas de un participante y su avatar, con prefijo.
 * La calificación promedio de un guía se deriva de las valoraciones de sus tours.
 * @param {string} p  alias de la tabla participante
 * @param {string} a  alias de la tabla avatar
 * @param {string} x  prefijo de las columnas resultantes
 */
export function columnasParticipante(p, a, x) {
  return `
    ${p}.id_participante AS ${x}id, ${p}.tipo AS ${x}tipo, ${p}.nombre AS ${x}nombre,
    ${p}.apellido AS ${x}apellido, ${p}.correo AS ${x}correo, ${p}.idioma AS ${x}idioma,
    ${p}.zona_horaria AS ${x}zona_horaria, ${p}.nivel AS ${x}nivel, ${p}.puntos AS ${x}puntos,
    ${p}.subtitulos_activos AS ${x}subtitulos, ${p}.descripcion_imagenes AS ${x}descripcion_img,
    ${p}.version AS ${x}version, ${p}.activo AS ${x}activo, ${p}.especialidad AS ${x}especialidad,
    ${p}.tours_realizados AS ${x}tours_realizados,
    (SELECT ROUND(AVG(v.puntuacion), 1) FROM valoracion v JOIN tour tv ON tv.id_tour = v.id_tour
      WHERE tv.id_guia = ${p}.id_participante) AS ${x}calificacion,
    ${a}.id_avatar AS ${x}a_id, ${a}.iniciales AS ${x}a_iniciales, ${a}.color_hex AS ${x}a_color,
    ${a}.rol AS ${x}a_rol, ${a}.estado_conexion AS ${x}a_estado, ${a}.version_estado AS ${x}a_version`;
}

/**
 * Reconstruye un Participante (o GuiaDeTurista) con su avatar.
 * @param {Record<string, any>} fila
 * @param {string} x prefijo usado en columnasParticipante
 * @returns {Participante}
 */
export function participanteDesdeFila(fila, x = '') {
  const datos = {
    idParticipante: fila[`${x}id`],
    nombre: fila[`${x}nombre`],
    apellido: fila[`${x}apellido`],
    correo: fila[`${x}correo`],
    idioma: fila[`${x}idioma`],
    zonaHoraria: fila[`${x}zona_horaria`],
    nivel: fila[`${x}nivel`],
    puntos: fila[`${x}puntos`],
    subtitulosActivos: fila[`${x}subtitulos`] === 1,
    descripcionImagenes: fila[`${x}descripcion_img`] === 1,
    version: fila[`${x}version`],
    activo: fila[`${x}activo`] === 1,
  };
  const participante =
    fila[`${x}tipo`] === TipoParticipante.GUIA
      ? new GuiaDeTurista({
          ...datos,
          especialidad: fila[`${x}especialidad`] ?? undefined,
          toursRealizados: fila[`${x}tours_realizados`] ?? 0,
          calificacionPromedio: fila[`${x}calificacion`] ?? null,
        })
      : new Participante(datos);

  if (fila[`${x}a_id`]) {
    participante.asignarAvatar(
      new Avatar({
        idAvatar: fila[`${x}a_id`],
        iniciales: fila[`${x}a_iniciales`],
        colorHex: fila[`${x}a_color`],
        rol: fila[`${x}a_rol`],
        estadoConexion: fila[`${x}a_estado`],
        versionEstado: fila[`${x}a_version`],
        participante,
      }),
    );
  }
  return participante;
}

/** Columnas de un tour, más el conteo de inscripciones (para /lugaresDisponibles). */
export const COLUMNAS_TOUR = `
  t.id_tour, t.codigo, t.titulo, t.descripcion, t.categoria, t.fecha_hora, t.duracion_min,
  t.capacidad, t.nombre_grupo, t.idioma_base, t.estado, t.id_guia,
  (SELECT COUNT(*) FROM inscripcion i WHERE i.id_tour = t.id_tour) AS inscritos`;

/**
 * Reconstruye un Tour. Si se pasa un caché de guías, los tours de un mismo guía
 * comparten la misma instancia (la asociación "dirige" queda consistente).
 * @param {Record<string, any>} fila
 * @param {Map<string, GuiaDeTurista>} [guias]
 */
export function tourDesdeFila(fila, guias = new Map()) {
  const tour = new Tour({
    idTour: fila.id_tour,
    codigo: fila.codigo,
    titulo: fila.titulo,
    descripcion: fila.descripcion,
    categoria: fila.categoria,
    fechaHora: fila.fecha_hora,
    duracionMin: fila.duracion_min,
    capacidad: fila.capacidad,
    nombreGrupo: fila.nombre_grupo,
    idiomaBase: fila.idioma_base,
    estado: fila.estado,
    inscritos: fila.inscritos,
  });
  if (fila.g_id) {
    let guia = guias.get(fila.g_id);
    if (!guia) {
      guia = /** @type {GuiaDeTurista} */ (participanteDesdeFila(fila, 'g_'));
      guias.set(fila.g_id, guia);
    }
    tour.asignarGuia(guia);
  }
  return tour;
}

/** @param {unknown} e */
export function esViolacionUnica(e) {
  return e instanceof Error && /UNIQUE constraint failed/i.test(e.message);
}
