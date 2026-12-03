/**
 * Casos de uso administrativos del panel del guía:
 * gestión de participantes y roles de avatar, zonas geográficas, tours y red de servidores.
 * Todas las operaciones pasan por los métodos del modelo GuiaDeTurista.
 */
import { GuiaDeTurista } from '../model/GuiaDeTurista.js';
import { Participante } from '../model/Participante.js';
import { ZonaGeografica } from '../model/ZonaGeografica.js';
import { AccesoMinimo, EstadoZona, Rol, assertEnum } from '../model/enums.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../model/errors.js';
import * as v from '../model/validacion.js';
import * as nodoRepo from '../repo/nodoRepo.js';
import * as participanteRepo from '../repo/participanteRepo.js';
import * as tourRepo from '../repo/tourRepo.js';
import * as zonaRepo from '../repo/zonaRepo.js';
import { hashPassword } from '../security/password.js';
import { obtenerCuentaActiva } from './authService.js';

const PASSWORD_INICIAL_ADMIN = 'RutaSagrada2026';

/**
 * Carga la cuenta del guía en sesión desde D1 y valida que siga activa y sea GuiaDeTurista.
 * @param {D1Database} db
 * @param {import('../security/session.js').ClaimsSesion} sesion
 * @returns {Promise<GuiaDeTurista>}
 */
async function obtenerGuiaActivo(db, sesion) {
  const cuenta = await obtenerCuentaActiva(db, sesion.sub);
  if (!(cuenta instanceof GuiaDeTurista)) {
    throw new ForbiddenError('SOLO_GUIAS', 'Esta operación está reservada para cuentas de guía.');
  }
  return cuenta;
}

/** @param {string} id @param {string} campo */
function uuidValido(id, campo, codigoNoEncontrado, mensaje) {
  try {
    return v.uuid(id, campo);
  } catch {
    throw new NotFoundError(codigoNoEncontrado, mensaje);
  }
}

/** @param {string} id */
function idZonaValido(id) {
  const n = Number(id);
  if (!Number.isInteger(n) || n < 1) {
    throw new NotFoundError('ZONA_NO_ENCONTRADA', 'La zona geográfica no existe.');
  }
  return n;
}

/**
 * Resumen operativo del panel principal del guía.
 * @param {D1Database} db
 * @param {import('../security/session.js').ClaimsSesion} sesion
 */
export async function resumen(db, sesion) {
  await obtenerGuiaActivo(db, sesion);
  return tourRepo.resumenOperaciones(db);
}

// ── Participantes y roles ──────────────────────────────────────────────────

/**
 * @param {D1Database} db
 * @param {import('../security/session.js').ClaimsSesion} sesion
 * @param {{ q?: string, rol?: string }} [filtros]
 */
export async function listarParticipantes(db, sesion, { q, rol } = {}) {
  await obtenerGuiaActivo(db, sesion);
  const filtroRol = rol ? assertEnum(Rol, rol, 'rol') : null;
  const busqueda = q?.trim() ? q.trim().slice(0, 80) : null;
  const lista = await participanteRepo.listar(db, { q: busqueda, rol: filtroRol });
  return lista.map(({ participante, idZona, zonaNombre, idNodo }) => ({
    ...participante.toJSON(),
    idZona,
    zonaNombre,
    idNodo,
  }));
}

/**
 * Alta de un participante o guía desde el panel administrativo.
 * @param {D1Database} db
 * @param {import('../security/session.js').ClaimsSesion} sesion
 * @param {Record<string, unknown>} datos
 */
export async function crearParticipante(db, sesion, datos) {
  const guia = await obtenerGuiaActivo(db, sesion);

  let nombre = /** @type {string} */ (datos.nombre);
  let apellido = /** @type {string} */ (datos.apellido);
  if ((!nombre || !apellido) && typeof datos.nombreCompleto === 'string') {
    const partes = datos.nombreCompleto.trim().split(/\s+/);
    nombre = partes[0] ?? '';
    apellido = partes.slice(1).join(' ');
  }

  const rolObjetivo = datos.rol !== undefined ? assertEnum(Rol, datos.rol, 'rol') : Rol.EXPLORADOR;
  const esRolGuia = rolObjetivo === Rol.GUIA_PRINCIPAL || rolObjetivo === Rol.GUIA_ASISTENTE;

  const base = {
    nombre,
    apellido,
    correo: /** @type {string} */ (datos.correo),
    idioma: /** @type {string | undefined} */ (datos.idioma ?? undefined),
    zonaHoraria: /** @type {string | undefined} */ (datos.zonaHoraria ?? undefined),
  };

  const nuevo = esRolGuia
    ? GuiaDeTurista.registrar({ ...base, especialidad: /** @type {string | undefined} */ (datos.especialidad ?? undefined) })
    : Participante.registrar(base);

  // Aplica la regla de control de acceso basado en roles del dominio.
  guia.asignarRol(nuevo.avatar, rolObjetivo);

  let idZona = null;
  let zonaNombre = null;
  if (datos.idZona !== undefined && datos.idZona !== null && datos.idZona !== '') {
    const zona = await zonaRepo.buscarPorId(db, idZonaValido(String(datos.idZona)));
    if (!zona) throw new NotFoundError('ZONA_NO_ENCONTRADA', 'La zona inicial seleccionada no existe.');
    idZona = zona.idZona;
    zonaNombre = zona.nombre;
  }

  const password = datos.password !== undefined && datos.password !== ''
    ? String(datos.password)
    : PASSWORD_INICIAL_ADMIN;
  if (password.length < 8 || password.length > 128) {
    throw new ValidationError('PASSWORD_DEBIL', 'La contraseña debe tener entre 8 y 128 caracteres.', 'password');
  }

  await participanteRepo.crear(db, nuevo, await hashPassword(password), { idZona });
  return { ...nuevo.toJSON(), idZona, zonaNombre };
}

/**
 * Edita datos personales, rol del avatar o zona actual de un participante.
 * @param {D1Database} db
 * @param {import('../security/session.js').ClaimsSesion} sesion
 * @param {string} idParticipante
 * @param {Record<string, unknown>} datos
 */
export async function editarParticipante(db, sesion, idParticipante, datos) {
  const guia = await obtenerGuiaActivo(db, sesion);
  const id = uuidValido(idParticipante, 'idParticipante', 'PARTICIPANTE_NO_ENCONTRADO', 'El participante no existe.');
  const objetivo = await participanteRepo.buscarPorId(db, id);
  if (!objetivo || !objetivo.activo) {
    throw new NotFoundError('PARTICIPANTE_NO_ENCONTRADO', 'El participante no existe.');
  }

  const cambiosPerfil = {};
  if (typeof datos.nombreCompleto === 'string' && datos.nombre === undefined && datos.apellido === undefined) {
    const partes = datos.nombreCompleto.trim().split(/\s+/);
    cambiosPerfil.nombre = partes[0] ?? '';
    cambiosPerfil.apellido = partes.slice(1).join(' ');
  }
  for (const campo of ['nombre', 'apellido', 'idioma', 'zonaHoraria', 'subtitulosActivos', 'descripcionImagenes']) {
    if (datos[campo] !== undefined) cambiosPerfil[campo] = datos[campo];
  }
  if (Object.keys(cambiosPerfil).length > 0) {
    guia.gestionarParticipante(objetivo, cambiosPerfil);
  }

  let actualizarAvatar = false;
  if (datos.rol !== undefined && datos.rol !== objetivo.avatar.rol) {
    guia.asignarRol(objetivo.avatar, /** @type {string} */ (datos.rol));
    actualizarAvatar = true;
  }

  let actualizarZona = false;
  let idZona = null;
  let zonaNombre = null;
  if (datos.idZona !== undefined) {
    actualizarZona = true;
    if (datos.idZona !== null && datos.idZona !== '') {
      const zona = await zonaRepo.buscarPorId(db, idZonaValido(String(datos.idZona)));
      if (!zona) throw new NotFoundError('ZONA_NO_ENCONTRADA', 'La zona seleccionada no existe.');
      idZona = zona.idZona;
      zonaNombre = zona.nombre;
    }
  }

  await participanteRepo.actualizar(db, objetivo, { actualizarAvatar, actualizarZona, idZona });
  return { ...objetivo.toJSON(), ...(actualizarZona ? { idZona, zonaNombre } : {}) };
}

/**
 * Baja lógica de un participante y desconexión de su avatar.
 * @param {D1Database} db
 * @param {import('../security/session.js').ClaimsSesion} sesion
 * @param {string} idParticipante
 */
export async function eliminarParticipante(db, sesion, idParticipante) {
  const guia = await obtenerGuiaActivo(db, sesion);
  const id = uuidValido(idParticipante, 'idParticipante', 'PARTICIPANTE_NO_ENCONTRADO', 'El participante no existe.');
  const objetivo = id === guia.idParticipante ? guia : await participanteRepo.buscarPorId(db, id);
  if (!objetivo || !objetivo.activo) {
    throw new NotFoundError('PARTICIPANTE_NO_ENCONTRADO', 'El participante no existe.');
  }
  guia.gestionarParticipante(objetivo, { darDeBaja: true });
  await participanteRepo.darDeBaja(db, objetivo);
}

// ── Zonas geográficas ──────────────────────────────────────────────────────

/**
 * @param {D1Database} db
 * @param {import('../security/session.js').ClaimsSesion} sesion
 */
export async function listarZonas(db, sesion) {
  await obtenerGuiaActivo(db, sesion);
  return zonaRepo.listar(db);
}

/**
 * @param {D1Database} db
 * @param {import('../security/session.js').ClaimsSesion} sesion
 * @param {Record<string, unknown>} datos
 */
export async function crearZona(db, sesion, datos) {
  await obtenerGuiaActivo(db, sesion);
  // Validación mediante el constructor del modelo de dominio antes de persistir.
  const borrador = new ZonaGeografica({
    idZona: 1,
    nombre: /** @type {string} */ (datos.nombre),
    accesoMinimo: /** @type {string | undefined} */ (datos.accesoMinimo ?? AccesoMinimo.TODOS),
    nivelMinimo: datos.nivelMinimo !== undefined ? Number(datos.nivelMinimo) : 0,
    capacidadMax: Number(datos.capacidadMax),
    estado: /** @type {string | undefined} */ (datos.estado ?? EstadoZona.DISPONIBLE),
  });
  return zonaRepo.crear(db, {
    nombre: borrador.nombre,
    accesoMinimo: borrador.accesoMinimo,
    nivelMinimo: borrador.nivelMinimo,
    capacidadMax: borrador.capacidadMax,
    estado: borrador.estado,
  });
}

/**
 * @param {D1Database} db
 * @param {import('../security/session.js').ClaimsSesion} sesion
 * @param {string} idZona
 * @param {Record<string, unknown>} datos
 */
export async function configurarZona(db, sesion, idZona, datos) {
  const guia = await obtenerGuiaActivo(db, sesion);
  const zona = await zonaRepo.buscarPorId(db, idZonaValido(idZona));
  if (!zona) throw new NotFoundError('ZONA_NO_ENCONTRADA', 'La zona geográfica no existe.');

  const cambios = {};
  if (datos.nombre !== undefined) cambios.nombre = datos.nombre;
  if (datos.accesoMinimo !== undefined) cambios.accesoMinimo = datos.accesoMinimo;
  if (datos.nivelMinimo !== undefined) cambios.nivelMinimo = Number(datos.nivelMinimo);
  if (datos.capacidadMax !== undefined) cambios.capacidadMax = Number(datos.capacidadMax);
  if (datos.estado !== undefined) cambios.estado = datos.estado;

  guia.configurarZona(zona, cambios);
  await zonaRepo.actualizar(db, zona);
  return zona;
}

// ── Tours (creación y supervisión) ─────────────────────────────────────────

/**
 * @param {D1Database} db
 * @param {import('../security/session.js').ClaimsSesion} sesion
 */
export async function listarTours(db, sesion) {
  await obtenerGuiaActivo(db, sesion);
  const lista = await tourRepo.listarTodos(db);
  return lista.map(({ tour, idNodo }) => ({ ...tour.toJSON(), idNodo }));
}

/**
 * @param {D1Database} db
 * @param {import('../security/session.js').ClaimsSesion} sesion
 * @param {Record<string, unknown>} datos
 */
export async function crearTour(db, sesion, datos) {
  const guia = await obtenerGuiaActivo(db, sesion);

  const idsZonas = Array.isArray(datos.zonas) ? datos.zonas.map((z) => Number(z)) : [];
  if (idsZonas.length === 0 || idsZonas.some((z) => !Number.isInteger(z) || z < 1)) {
    throw new ValidationError('CAMPO_REQUERIDO', 'Selecciona al menos una zona para la ruta del tour.', 'zonas');
  }
  const mapaZonas = await zonaRepo.buscarPorIds(db, idsZonas);
  const zonas = idsZonas.map((id) => {
    const z = mapaZonas.get(id);
    if (!z) throw new NotFoundError('ZONA_NO_ENCONTRADA', `La zona ${id} no existe.`);
    return z;
  });

  let guiaAsignado = guia;
  if (datos.idGuia === null || datos.idGuia === '') {
    guiaAsignado = null;
  } else if (typeof datos.idGuia === 'string' && datos.idGuia !== guia.idParticipante) {
    const idG = uuidValido(datos.idGuia, 'idGuia', 'GUIA_NO_ENCONTRADO', 'El guía seleccionado no existe.');
    const encontrado = await participanteRepo.buscarPorId(db, idG);
    if (!(encontrado instanceof GuiaDeTurista) || !encontrado.activo) {
      throw new NotFoundError('GUIA_NO_ENCONTRADO', 'El guía seleccionado no existe.');
    }
    guiaAsignado = encontrado;
  }

  let nodo = null;
  if (typeof datos.idNodo === 'string' && datos.idNodo.trim()) {
    const encontrado = await nodoRepo.buscarPorId(db, datos.idNodo.trim());
    if (!encontrado) throw new NotFoundError('NODO_NO_ENCONTRADO', 'El nodo servidor seleccionado no existe.');
    nodo = encontrado.nodo;
  }

  const codigo = typeof datos.codigo === 'string' && datos.codigo.trim()
    ? datos.codigo.trim()
    : `TOUR-${String(Math.floor(1000 + Math.random() * 9000))}`;

  const tour = guia.crearTour({
    codigo,
    titulo: /** @type {string} */ (datos.titulo),
    descripcion: /** @type {string | undefined} */ (datos.descripcion ?? ''),
    categoria: /** @type {string} */ (datos.categoria ?? 'Historia'),
    fechaHora: /** @type {string} */ (datos.fechaHora),
    duracionMin: datos.duracionMin !== undefined ? Number(datos.duracionMin) : 60,
    capacidad: Number(datos.capacidad),
    nombreGrupo: /** @type {string} */ (datos.nombreGrupo || `Grupo ${datos.titulo ?? 'Chichén'}`).slice(0, 60),
    idiomaBase: /** @type {string | undefined} */ (datos.idiomaBase ?? 'es'),
    zonas,
    nodo,
  });

  if (guiaAsignado !== guia) {
    tour.asignarGuia(guiaAsignado);
  }

  await tourRepo.crear(db, tour);
  return tour;
}

/**
 * @param {D1Database} db
 * @param {import('../security/session.js').ClaimsSesion} sesion
 * @param {string} idTour
 * @param {Record<string, unknown>} datos
 */
export async function supervisarTour(db, sesion, idTour, datos) {
  const guia = await obtenerGuiaActivo(db, sesion);
  const id = uuidValido(idTour, 'idTour', 'TOUR_NO_ENCONTRADO', 'El tour no existe.');
  const tour = await tourRepo.buscarPorId(db, id);
  if (!tour) throw new NotFoundError('TOUR_NO_ENCONTRADO', 'El tour no existe.');

  guia.supervisar(tour, { estado: /** @type {string | undefined} */ (datos.estado) });
  await tourRepo.actualizarEstado(db, tour);
  return tour;
}

// ── Red de servidores (NodoServidor) ───────────────────────────────────────

/**
 * @param {D1Database} db
 * @param {import('../security/session.js').ClaimsSesion} sesion
 */
export async function consultarRed(db, sesion) {
  const guia = await obtenerGuiaActivo(db, sesion);
  const items = await nodoRepo.listar(db);
  // Valida autorización mediante GuiaDeTurista.consultarRed()
  guia.consultarRed(items.map((i) => i.nodo));

  const nodos = items.map(({ nodo, avataresConectados, toursAlojados }) => ({
    ...nodo.toJSON(),
    avataresSincronizados: avataresConectados,
    toursAlojados,
  }));
  const activos = nodos.filter((n) => n.estado !== 'FUERA_DE_SERVICIO').length;
  const latenciaPromedioMs = nodos.length > 0
    ? Math.round(nodos.reduce((s, n) => s + n.latenciaMs, 0) / nodos.length)
    : 0;
  const disponibilidad = nodos.length > 0 ? Number(((activos / nodos.length) * 100).toFixed(1)) : 100;

  return {
    resumen: { totalNodos: nodos.length, nodosActivos: activos, disponibilidad, latenciaPromedioMs },
    nodos,
  };
}

/**
 * Ejecuta NodoServidor.sincronizarNodos() sobre el nodo solicitado.
 * @param {D1Database} db
 * @param {import('../security/session.js').ClaimsSesion} sesion
 * @param {string} idNodo
 */
export async function sincronizarNodo(db, sesion, idNodo) {
  await obtenerGuiaActivo(db, sesion);
  const encontrado = await nodoRepo.buscarPorId(db, idNodo);
  if (!encontrado) throw new NotFoundError('NODO_NO_ENCONTRADO', 'El nodo servidor no existe.');
  encontrado.nodo.sincronizarNodos();
  return {
    ...encontrado.nodo.toJSON(),
    avataresSincronizados: encontrado.avataresConectados,
    toursAlojados: encontrado.toursAlojados,
    sincronizadoEn: new Date().toISOString(),
  };
}
