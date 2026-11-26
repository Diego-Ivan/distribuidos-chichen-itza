/**
 * Enumeraciones del diagrama UML. Se congelan para que funcionen como dominios
 * cerrados de valores: no se pueden agregar, quitar ni modificar en tiempo de ejecución.
 */
import { ValidationError } from './errors.js';

export const Rol = Object.freeze({
  EXPLORADOR: 'EXPLORADOR',
  FOTOGRAFO: 'FOTOGRAFO',
  GUIA_ASISTENTE: 'GUIA_ASISTENTE',
  GUIA_PRINCIPAL: 'GUIA_PRINCIPAL',
});

export const EstadoConexion = Object.freeze({
  EN_LINEA: 'EN_LINEA',
  EN_RECORRIDO: 'EN_RECORRIDO',
  DESCONECTADO: 'DESCONECTADO',
});

export const ModalidadTour = Object.freeze({
  CON_GUIA: 'CON_GUIA',
  SIN_GUIA: 'SIN_GUIA',
});

export const EstadoTour = Object.freeze({
  PROXIMO: 'PROXIMO',
  EN_VIVO: 'EN_VIVO',
  COMPLETADO: 'COMPLETADO',
});

export const AccesoMinimo = Object.freeze({
  TODOS: 'TODOS',
  CON_GUIA: 'CON_GUIA',
  SOLO_GUIAS: 'SOLO_GUIAS',
});

export const EstadoZona = Object.freeze({
  DISPONIBLE: 'DISPONIBLE',
  MANTENIMIENTO: 'MANTENIMIENTO',
  ACCESO_RESTRINGIDO: 'ACCESO_RESTRINGIDO',
});

export const EstadoNodo = Object.freeze({
  OPERATIVO: 'OPERATIVO',
  CARGA_ALTA: 'CARGA_ALTA',
  FUERA_DE_SERVICIO: 'FUERA_DE_SERVICIO',
});

// Dominios adicionales que el diseño usa como listas cerradas en los formularios.

/** Tipo de cuenta: discrimina Participante de su especialización GuiaDeTurista. */
export const TipoParticipante = Object.freeze({
  PARTICIPANTE: 'PARTICIPANTE',
  GUIA: 'GUIA',
});

export const Idioma = Object.freeze({
  ES: 'es',
  EN: 'en',
});

export const CategoriaTour = Object.freeze({
  ARQUITECTURA: 'Arquitectura',
  HISTORIA: 'Historia',
  ASTRONOMIA: 'Astronomía',
  NATURALEZA: 'Naturaleza',
});

/**
 * Verifica que `valor` pertenezca a la enumeración y lo devuelve.
 * @template {Record<string, string>} E
 * @param {E} enumeracion
 * @param {unknown} valor
 * @param {string} campo
 * @returns {E[keyof E]}
 */
export function assertEnum(enumeracion, valor, campo) {
  if (!Object.values(enumeracion).includes(/** @type {any} */ (valor))) {
    throw new ValidationError(
      'VALOR_FUERA_DE_DOMINIO',
      `El valor de "${campo}" debe ser uno de: ${Object.values(enumeracion).join(', ')}.`,
      campo,
    );
  }
  return /** @type {E[keyof E]} */ (valor);
}
