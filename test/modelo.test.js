import { describe, expect, it } from 'vitest';
import { Avatar } from '../src/model/Avatar.js';
import { GuiaDeTurista } from '../src/model/GuiaDeTurista.js';
import { Participante } from '../src/model/Participante.js';
import { Tour } from '../src/model/Tour.js';
import { ZonaGeografica } from '../src/model/ZonaGeografica.js';
import { ParadaRuta } from '../src/model/ParadaRuta.js';
import { EstadoTour, ModalidadTour, Rol } from '../src/model/enums.js';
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
