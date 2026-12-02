import { describe, expect, it } from 'vitest';
import { Avatar } from '../src/model/Avatar.js';
import { Constancia } from '../src/model/Constancia.js';
import { EstadisticaRecorrido } from '../src/model/EstadisticaRecorrido.js';
import { GuiaDeTurista } from '../src/model/GuiaDeTurista.js';
import { Hallazgo } from '../src/model/Hallazgo.js';
import { Mensaje } from '../src/model/Mensaje.js';
import { NodoServidor } from '../src/model/NodoServidor.js';
import { Participante } from '../src/model/Participante.js';
import { Tour } from '../src/model/Tour.js';
import { Valoracion } from '../src/model/Valoracion.js';
import { ZonaGeografica } from '../src/model/ZonaGeografica.js';
import { ParadaRuta } from '../src/model/ParadaRuta.js';
import { AccesoMinimo, EstadoConexion, EstadoNodo, EstadoTour, EstadoZona, ModalidadTour, Rol } from '../src/model/enums.js';
import { ConflictError, ForbiddenError, ValidationError } from '../src/model/errors.js';

const datosParticipante = (extra = {}) => ({
  nombre: 'Alex',
  apellido: 'Morgan',
  correo: 'Alex.Morgan@Ejemplo.com',
  ...extra,
});

const nuevoTour = (extra = {}) =>
  new Tour({
    idTour: crypto.randomUUID(),
    codigo: 'TOUR-T1',
    titulo: 'Tour de prueba',
    categoria: 'Historia',
    fechaHora: '2026-12-01T15:00:00Z',
    duracionMin: 60,
    capacidad: 2,
    nombreGrupo: 'Grupo Prueba',
    ...extra,
  });

const nuevoGuia = () => {
  const g = GuiaDeTurista.registrar({ nombre: 'Ana', apellido: 'Torres', correo: 'ana@ejemplo.com' });
  return /** @type {GuiaDeTurista} */ (g);
};

describe('Participante', () => {
  it('registrar() normaliza el correo y crea su avatar por composición', () => {
    const p = Participante.registrar(datosParticipante());
    expect(p.correo).toBe('alex.morgan@ejemplo.com');
    expect(p.avatar).toBeInstanceOf(Avatar);
    expect(p.avatar.participante).toBe(p);
    expect(p.avatar.iniciales).toBe('AM');
    expect(p.avatar.rol).toBe(Rol.EXPLORADOR);
  });

  it('mantiene los atributos privados', () => {
    const p = Participante.registrar(datosParticipante());
    expect(Object.keys(p)).toEqual([]);
    expect(() => {
      // @ts-expect-error: no hay setter público
      p.correo = 'otro@ejemplo.com';
    }).toThrow(TypeError);
  });

  it.each([
    [{ correo: 'maria.lopez' }, 'correo'],
    [{ nombre: '   ' }, 'nombre'],
    [{ idioma: 'fr' }, 'idioma'],
    [{ zonaHoraria: 'Marte/Olympus' }, 'zonaHoraria'],
  ])('rechaza datos inválidos %o', (extra, campo) => {
    expect(() => Participante.registrar(datosParticipante(extra))).toThrow(
      expect.objectContaining({ name: 'ValidationError', field: campo }),
    );
  });

  it('no permite reemplazar el avatar ni asignar uno ajeno', () => {
    const p = Participante.registrar(datosParticipante());
    const otro = Participante.registrar(datosParticipante({ correo: 'b@ejemplo.com' }));
    expect(() => p.asignarAvatar(otro.avatar)).toThrow(ValidationError);
    const segundo = Avatar.crearPara(p);
    expect(() => p.asignarAvatar(segundo)).toThrow(ConflictError);
  });

  it('darDeBaja() es lógica y no se repite', () => {
    const p = Participante.registrar(datosParticipante());
    p.darDeBaja();
    expect(p.activo).toBe(false);
    expect(() => p.darDeBaja()).toThrow(ConflictError);
  });

  it('toJSON() nunca expone credenciales', () => {
    const json = JSON.stringify(Participante.registrar(datosParticipante()));
    expect(json).not.toMatch(/password|hash/i);
  });
});

describe('GuiaDeTurista', () => {
  it('es un Participante con avatar de guía principal', () => {
    const g = nuevoGuia();
    expect(g).toBeInstanceOf(Participante);
    expect(g.tipo).toBe('GUIA');
    expect(g.avatar.rol).toBe(Rol.GUIA_PRINCIPAL);
  });

  it('mantiene la asociación "dirige" consistente en ambos extremos', () => {
    const g1 = nuevoGuia();
    const g2 = nuevoGuia();
    const t = nuevoTour();
    g1.agregarTour(t);
    expect(t.guia).toBe(g1);
    expect(g1.tours).toContain(t);

    t.asignarGuia(g2);
    expect(g1.tours).not.toContain(t);
    expect(g2.tours).toContain(t);

    g2.quitarTour(t);
    expect(t.guia).toBeNull();
  });
});

describe('Tour.inscribir()', () => {
  it('crea la inscripción y la vincula en ambos extremos', () => {
    const t = nuevoTour();
    const p = Participante.registrar(datosParticipante());
    const i = t.inscribir(p.avatar, 'es', ModalidadTour.SIN_GUIA);
    expect(i.tour).toBe(t);
    expect(p.avatar.inscripciones).toContain(i);
    expect(t.lugaresDisponibles()).toBe(1);
  });

  it('rechaza una segunda inscripción del mismo avatar', () => {
    const t = nuevoTour();
    const p = Participante.registrar(datosParticipante());
    t.inscribir(p.avatar, 'es', ModalidadTour.SIN_GUIA);
    expect(() => t.inscribir(p.avatar, 'es', ModalidadTour.SIN_GUIA)).toThrow(
      expect.objectContaining({ code: 'YA_INSCRITO' }),
    );
  });

  it('respeta la capacidad', () => {
    const t = nuevoTour({ capacidad: 1 });
    t.inscribir(Participante.registrar(datosParticipante()).avatar, 'es', 'SIN_GUIA');
    const otro = Participante.registrar(datosParticipante({ correo: 'b@ejemplo.com' }));
    expect(() => t.inscribir(otro.avatar, 'es', 'SIN_GUIA')).toThrow(
      expect.objectContaining({ code: 'TOUR_LLENO' }),
    );
  });

  it('exige guía para la modalidad CON_GUIA', () => {
    const t = nuevoTour();
    const p = Participante.registrar(datosParticipante());
    expect(() => t.inscribir(p.avatar, 'es', 'CON_GUIA')).toThrow(
      expect.objectContaining({ code: 'MODALIDAD_SIN_GUIA', field: 'modalidad' }),
    );
    t.asignarGuia(nuevoGuia());
    expect(t.inscribir(p.avatar, 'es', 'CON_GUIA').modalidad).toBe('CON_GUIA');
  });

  it('impide que el guía se inscriba a su propio tour', () => {
    const g = nuevoGuia();
    const t = nuevoTour();
    t.asignarGuia(g);
    expect(() => t.inscribir(g.avatar, 'es', 'CON_GUIA')).toThrow(
      expect.objectContaining({ code: 'GUIA_DEL_TOUR' }),
    );
  });

  it('rechaza tours completados, cuentas dadas de baja y valores fuera de dominio', () => {
    const p = Participante.registrar(datosParticipante());
    expect(() => nuevoTour({ estado: EstadoTour.COMPLETADO }).inscribir(p.avatar, 'es', 'SIN_GUIA')).toThrow(
      expect.objectContaining({ code: 'TOUR_COMPLETADO' }),
    );
    expect(() => nuevoTour().inscribir(p.avatar, 'fr', 'SIN_GUIA')).toThrow(ValidationError);
    expect(() => nuevoTour().inscribir(p.avatar, 'es', 'EN_BICICLETA')).toThrow(ValidationError);
    p.darDeBaja();
    expect(() => nuevoTour().inscribir(p.avatar, 'es', 'SIN_GUIA')).toThrow(ForbiddenError);
  });

  it('valida restricciones de construcción', () => {
    expect(() => nuevoTour({ capacidad: 0 })).toThrow(ValidationError);
    expect(() => nuevoTour({ categoria: 'Gastronomía' })).toThrow(ValidationError);
    expect(() => nuevoTour({ inscritos: 3 })).toThrow(expect.objectContaining({ code: 'CUPO_EXCEDIDO' }));
    expect(() => nuevoTour({ idTour: '42' })).toThrow(expect.objectContaining({ field: 'idTour' }));
  });
});

describe('ZonaGeografica y ParadaRuta', () => {
  const zona = (extra = {}) => new ZonaGeografica({ idZona: 1, nombre: 'Cenote Sagrado', capacidadMax: 10, ...extra });

  it('aplica la regla de acceso por rol', () => {
    const p = Participante.registrar(datosParticipante());
    const g = nuevoGuia();
    const conGuia = zona({ accesoMinimo: 'CON_GUIA' });
    const tour = nuevoTour();
    expect(conGuia.permiteAcceso(p.avatar, tour)).toBe(false);
    tour.asignarGuia(g);
    expect(conGuia.permiteAcceso(p.avatar, tour)).toBe(true);
    expect(zona({ accesoMinimo: 'SOLO_GUIAS' }).permiteAcceso(p.avatar, tour)).toBe(false);
    expect(zona({ accesoMinimo: 'SOLO_GUIAS' }).permiteAcceso(g.avatar, tour)).toBe(true);
    expect(zona({ estado: 'MANTENIMIENTO' }).permiteAcceso(g.avatar, tour)).toBe(false);
  });

  it('mantiene las paradas ordenadas y sin órdenes repetidos', () => {
    const t = nuevoTour();
    t.agregarParada(new ParadaRuta({ orden: 2, zona: zona() }));
    t.agregarParada(new ParadaRuta({ orden: 1, zona: zona({ idZona: 2, nombre: 'El Castillo' }) }));
    expect(t.paradas.map((p) => p.orden)).toEqual([1, 2]);
    expect(() => t.agregarParada(new ParadaRuta({ orden: 1, zona: zona() }))).toThrow(ConflictError);
  });
});

describe('Inscripcion.avanzar() — «Ir a la siguiente parada»', () => {
  const zona = (idZona, extra = {}) =>
    new ZonaGeografica({ idZona, nombre: `Zona ${idZona}`, capacidadMax: 10, ...extra });

  function tourEnVivo({ conGuia = true, zonas = [zona(1), zona(2), zona(3)] } = {}) {
    const t = nuevoTour({ estado: EstadoTour.EN_VIVO, capacidad: 5 });
    zonas.forEach((z, i) => t.agregarParada(new ParadaRuta({ orden: i + 1, zona: z })));
    if (conGuia) t.asignarGuia(nuevoGuia());
    return t;
  }

  it('recorre la ruta en orden, mueve al avatar y deriva el progreso', () => {
    const t = tourEnVivo();
    const p = Participante.registrar(datosParticipante());
    const i = t.inscribir(p.avatar, 'es', 'CON_GUIA');
    expect(i.paradaActual).toBeNull();
    expect(i.siguienteParada().orden).toBe(1);

    expect(i.avanzar().orden).toBe(1);
    expect(p.avatar.estadoConexion).toBe('EN_RECORRIDO');
    expect(p.avatar.zona.idZona).toBe(1);
    expect(i.progresoPorcentaje).toBe(33);

    i.avanzar();
    i.avanzar();
    expect(i.paradaActual).toBe(3);
    expect(i.progresoPorcentaje).toBe(100);
    expect(i.siguienteParada()).toBeNull();
    expect(() => i.avanzar()).toThrow(expect.objectContaining({ code: 'RECORRIDO_TERMINADO' }));
  });

  it('sólo funciona con el tour en vivo', () => {
    const t = nuevoTour();
    t.agregarParada(new ParadaRuta({ orden: 1, zona: zona(1) }));
    const i = t.inscribir(Participante.registrar(datosParticipante()).avatar, 'es', 'SIN_GUIA');
    expect(() => i.avanzar()).toThrow(expect.objectContaining({ code: 'TOUR_NO_EN_VIVO' }));
  });

  it('respeta las reglas de acceso de la zona sin modificar al avatar', () => {
    const t = tourEnVivo({ conGuia: false, zonas: [zona(1), zona(2, { accesoMinimo: 'CON_GUIA' })] });
    const p = Participante.registrar(datosParticipante());
    const i = t.inscribir(p.avatar, 'es', 'SIN_GUIA');
    i.avanzar();
    const version = p.avatar.versionEstado;
    expect(() => i.avanzar()).toThrow(ForbiddenError);
    expect(i.paradaActual).toBe(1);
    expect(p.avatar.zona.idZona).toBe(1);
    expect(p.avatar.versionEstado).toBe(version);
  });
});

describe('NodoServidor — red distribuida y replicación', () => {
  const nuevoNodo = (idNodo, extra = {}) =>
    new NodoServidor({ idNodo, region: `Región ${idNodo}`, latenciaMs: 20, cargaPorcentaje: 40, ...extra });

  it('mantiene atributos privados y valida restricciones de dominio', () => {
    const n = nuevoNodo('mx-cdmx');
    expect(Object.keys(n)).toEqual([]);
    expect(() => nuevoNodo('mx-cdmx', { cargaPorcentaje: 101 })).toThrow(ValidationError);
    expect(() => nuevoNodo('mx-cdmx', { latenciaMs: -5 })).toThrow(ValidationError);
    expect(() => nuevoNodo('mx-cdmx', { estado: 'APAGADO' })).toThrow(ValidationError);
  });

  it('mantiene la asociación reflexiva "colabora" simétrica y prohíbe autocolaboración', () => {
    const mx = nuevoNodo('mx-cdmx');
    const mia = nuevoNodo('us-mia');
    mx.agregarPar(mia);
    expect(mx.pares).toContain(mia);
    expect(mia.pares).toContain(mx);
    expect(() => mx.agregarPar(mx)).toThrow(expect.objectContaining({ code: 'AUTOCOLABORACION' }));

    mx.quitarPar(mia);
    expect(mx.pares).toEqual([]);
    expect(mia.pares).toEqual([]);
  });

  it('mantiene consistentes las asociaciones "aloja" (Tour) y "sincroniza" (Avatar)', () => {
    const mx = nuevoNodo('mx-cdmx');
    const mad = nuevoNodo('es-mad');
    const t = nuevoTour();
    const p = Participante.registrar(datosParticipante());

    mx.alojarTour(t);
    expect(t.nodo).toBe(mx);
    expect(mx.tours).toContain(t);

    t.asignarNodo(mad);
    expect(mx.tours).not.toContain(t);
    expect(mad.tours).toContain(t);

    mx.gestionarConexion(p.avatar);
    expect(p.avatar.estadoConexion).toBe(EstadoConexion.EN_LINEA);
    expect(p.avatar.nodo).toBe(mx);
    expect(mx.avatares).toContain(p.avatar);

    p.avatar.asignarNodo(mad);
    expect(mx.avatares).not.toContain(p.avatar);
    expect(mad.avatares).toContain(p.avatar);
  });

  it('replica estado de avatares y sincroniza nodos con convergencia monótona por versionEstado', () => {
    const mx = nuevoNodo('mx-cdmx');
    const mia = nuevoNodo('us-mia');
    const caido = nuevoNodo('br-sao', { estado: EstadoNodo.FUERA_DE_SERVICIO });
    mx.agregarPar(mia);
    mx.agregarPar(caido);

    const z = new ZonaGeografica({ idZona: 1, nombre: 'El Castillo', capacidadMax: 20 });
    const p = Participante.registrar(datosParticipante());
    mx.gestionarConexion(p.avatar);
    p.avatar.moverA(z);
    mx.replicarEstado(p.avatar);

    expect(mia.obtenerEstadoReplicado(p.avatar.idAvatar)).toMatchObject({
      estadoConexion: EstadoConexion.EN_RECORRIDO,
      idZona: 1,
      versionEstado: p.avatar.versionEstado,
    });
    // Nodo fuera de servicio no recibe réplicas
    expect(caido.obtenerEstadoReplicado(p.avatar.idAvatar)).toBeNull();

    // Una réplica vieja nunca sobrescribe una versión más reciente
    expect(
      mia.recibirReplica({
        idAvatar: p.avatar.idAvatar,
        rol: Rol.EXPLORADOR,
        estadoConexion: EstadoConexion.DESCONECTADO,
        idZona: null,
        versionEstado: 0,
        idNodoOrigen: 'mx-cdmx',
      }),
    ).toBe(false);
    expect(mia.obtenerEstadoReplicado(p.avatar.idAvatar)?.idZona).toBe(1);

    // Al recuperarse el nodo caído, sincronizarNodos() converge su estado
    caido.actualizarMetricas({ estado: EstadoNodo.OPERATIVO });
    mx.sincronizarNodos();
    expect(caido.obtenerEstadoReplicado(p.avatar.idAvatar)?.versionEstado).toBe(p.avatar.versionEstado);
  });

  it('rechaza conexiones y sincronización cuando el nodo está fuera de servicio o la cuenta inactiva', () => {
    const caido = nuevoNodo('br-sao', { estado: EstadoNodo.FUERA_DE_SERVICIO });
    const p = Participante.registrar(datosParticipante());
    expect(() => caido.gestionarConexion(p.avatar)).toThrow(ConflictError);
    expect(() => caido.replicarEstado(p.avatar)).toThrow(ConflictError);
    expect(() => caido.sincronizarNodos()).toThrow(ConflictError);

    const mx = nuevoNodo('mx-cdmx');
    p.darDeBaja();
    expect(() => mx.gestionarConexion(p.avatar)).toThrow(ForbiddenError);
  });
});

describe('Mensaje, Constancia, Hallazgo, Valoracion y EstadisticaRecorrido', () => {
  it('Mensaje.enviar() vincula Avatar y Tour y valida contenido y PK', () => {
    const p = Participante.registrar(datosParticipante());
    const t = nuevoTour();
    const m = Mensaje.enviar({ avatar: p.avatar, tour: t, contenido: '¡Hola desde El Castillo!' });
    expect(p.avatar.mensajes).toContain(m);
    expect(t.mensajes).toContain(m);
    m.asignarId(10);
    expect(m.idMensaje).toBe(10);
    expect(() => m.asignarId(11)).toThrow(ConflictError);
    expect(() => Mensaje.enviar({ avatar: p.avatar, tour: t, contenido: '   ' })).toThrow(ValidationError);
  });

  it('ZonaGeografica.registrarHallazgo() crea el hallazgo, actualiza /hallazgos y suma puntos', () => {
    const z = new ZonaGeografica({ idZona: 1, nombre: 'El Castillo', capacidadMax: 20 });
    const t = nuevoTour({ estado: EstadoTour.EN_VIVO });
    t.agregarParada(new ParadaRuta({ orden: 1, zona: z }));
    const p = Participante.registrar(datosParticipante());
    const ins = t.inscribir(p.avatar, 'es', ModalidadTour.SIN_GUIA);

    // Fuera de la zona no puede registrar hallazgo
    expect(() => z.registrarHallazgo(p.avatar)).toThrow(ConflictError);

    ins.avanzar();
    const h = z.registrarHallazgo(p.avatar, { puntosOtorgados: 1200 });
    expect(h).toBeInstanceOf(Hallazgo);
    expect(ins.hallazgos).toContain(h);
    expect(z.hallazgos).toContain(h);
    expect(p.hallazgos).toBe(1);
    expect(p.puntos).toBe(1200);
    expect(p.nivel).toBe(2);
  });

  it('Constancia.generarPara() exige recorrido completo y respeta multiplicidad 0..1', () => {
    const z = new ZonaGeografica({ idZona: 1, nombre: 'El Castillo', capacidadMax: 20 });
    const t = nuevoTour({ estado: EstadoTour.EN_VIVO });
    t.agregarParada(new ParadaRuta({ orden: 1, zona: z }));
    const p = Participante.registrar(datosParticipante());
    const ins = t.inscribir(p.avatar, 'es', ModalidadTour.SIN_GUIA);

    expect(() => Constancia.generarPara(ins)).toThrow(ConflictError);

    ins.avanzar();
    const c = Constancia.generarPara(ins);
    expect(ins.constancia).toBe(c);
    c.asignarId(7);
    expect(c.descargar()).toMatchObject({ folio: 'RS-000007', participante: 'Alex Morgan', codigoTour: 'TOUR-T1' });
    expect(() => Constancia.generarPara(ins)).toThrow(ConflictError);
  });

  it('Valoracion y EstadisticaRecorrido calculan derivados y validan rangos', () => {
    const p = Participante.registrar(datosParticipante());
    const t = nuevoTour();
    const val = Valoracion.emitir({ participante: p, tour: t, puntuacion: 5 });
    expect(p.valoraciones).toContain(val);
    expect(t.valoraciones).toContain(val);
    expect(() => Valoracion.emitir({ participante: p, tour: t, puntuacion: 6 })).toThrow(ValidationError);

    const est = new EstadisticaRecorrido({ idParticipante: p.idParticipante, toursCompletados: 2, minutosExplorados: 90 });
    est.agregarValoracion(val);
    est.agregarValoracion(Valoracion.emitir({ idParticipante: p.idParticipante, idTour: crypto.randomUUID(), puntuacion: 4 }));
    expect(est.horasExploradas).toBe(1.5);
    expect(est.valoracionPromedio).toBe(4.5);
  });
});

describe('GuiaDeTurista — operaciones administrativas del UML', () => {
  it('crearTour(), supervisar(), configurarZona(), asignarRol(), gestionarParticipante() y consultarRed()', () => {
    const guia = nuevoGuia();
    const mx = new NodoServidor({ idNodo: 'mx-cdmx', region: 'Ciudad de México' });
    const mia = new NodoServidor({ idNodo: 'us-mia', region: 'Miami' });
    mx.agregarPar(mia);
    mx.gestionarConexion(guia.avatar);

    const zona = new ZonaGeografica({ idZona: 1, nombre: 'El Castillo', capacidadMax: 20, ocupacionActual: 5 });
    const tour = guia.crearTour({
      codigo: 'TOUR-99',
      titulo: 'Recorrido nocturno',
      categoria: 'Astronomía',
      fechaHora: '2026-12-10T20:00:00Z',
      duracionMin: 60,
      capacidad: 15,
      nombreGrupo: 'Grupo Búho',
      zonas: [zona],
      nodo: mx,
    });
    expect(tour.guia).toBe(guia);
    expect(tour.nodo).toBe(mx);
    expect(tour.paradas).toHaveLength(1);

    guia.supervisar(tour, { estado: EstadoTour.EN_VIVO });
    expect(tour.estado).toBe(EstadoTour.EN_VIVO);

    guia.configurarZona(zona, { accesoMinimo: AccesoMinimo.CON_GUIA, capacidadMax: 25, estado: EstadoZona.DISPONIBLE });
    expect(zona.accesoMinimo).toBe(AccesoMinimo.CON_GUIA);
    expect(zona.capacidadMax).toBe(25);
    expect(() => guia.configurarZona(zona, { capacidadMax: 3 })).toThrow(ValidationError);

    const p = Participante.registrar(datosParticipante());
    guia.asignarRol(p.avatar, Rol.FOTOGRAFO);
    expect(p.avatar.rol).toBe(Rol.FOTOGRAFO);

    guia.gestionarParticipante(p, { nombre: 'Alexis' });
    expect(p.nombre).toBe('Alexis');
    guia.gestionarParticipante(p, { darDeBaja: true });
    expect(p.activo).toBe(false);
    expect(() => guia.gestionarParticipante(guia, { darDeBaja: true })).toThrow(ConflictError);

    const red = guia.consultarRed();
    expect(red).toContain(mx);
    expect(red).toContain(mia);
  });
});
