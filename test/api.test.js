import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

const BASE = 'https://chichen-itza.test';
const TOUR_GUIADO = '33333333-3333-4333-8333-000000000002'; // capacidad 20, guía Ana Torres
const TOUR_CAPACIDAD_2 = '33333333-3333-4333-8333-000000000004'; // sin guía, capacidad 2
const TOUR_COMPLETADO = '33333333-3333-4333-8333-000000000006';

/**
 * @param {string} ruta
 * @param {{ method?: string, body?: unknown, cookie?: string, headers?: Record<string, string> }} [opciones]
 */
async function api(ruta, { method = 'GET', body, cookie, headers = {} } = {}) {
  const res = await exports.default.fetch(
    new Request(`${BASE}${ruta}`, {
      method,
      headers: {
        // Como un navegador: las peticiones POST del mismo sitio incluyen Origin.
        ...(method !== 'GET' ? { origin: BASE } : {}),
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(cookie ? { cookie } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
  );
  const texto = await res.text();
  return { res, status: res.status, json: texto ? JSON.parse(texto) : null };
}

/** @param {Response} res */
const cookieDe = (res) => res.headers.get('set-cookie')?.split(';')[0] ?? '';

let contador = 0;
async function registrarNuevo(extra = {}) {
  const correo = `prueba${Date.now()}${contador++}@ejemplo.com`;
  const r = await api('/api/auth/register', {
    method: 'POST',
    body: { nombre: 'Prueba', apellido: 'Usuario', correo, password: 'secreto123', ...extra },
  });
  expect(r.status).toBe(201);
  return { correo, cookie: cookieDe(r.res), participante: r.json.participante };
}

describe('autenticación', () => {
  it('registro → me → logout → login', async () => {
    const { correo, cookie, participante } = await registrarNuevo();
    expect(participante.tipo).toBe('PARTICIPANTE');
    expect(participante.avatar.iniciales).toBe('PU');
    expect(JSON.stringify(participante)).not.toMatch(/password|hash/i);

    const me = await api('/api/auth/me', { cookie });
    expect(me.status).toBe(200);
    expect(me.json.participante.correo).toBe(correo);

    const salir = await api('/api/auth/logout', { method: 'POST', cookie });
    expect(salir.status).toBe(204);
    expect(salir.res.headers.get('set-cookie')).toMatch(/session=;.*Max-Age=0/i);

    const login = await api('/api/auth/login', {
      method: 'POST',
      body: { correo: correo.toUpperCase(), password: 'secreto123', perfil: 'participante' },
    });
    expect(login.status).toBe(200);
    expect(login.json.redirect).toBe('/participante.html');
    expect(login.res.headers.get('set-cookie')).toMatch(/HttpOnly/i);
    expect(login.res.headers.get('set-cookie')).toMatch(/SameSite=Lax/i);
  });

  it('la cookie con "recordar" dura 30 días', async () => {
    const { correo } = await registrarNuevo();
    const login = await api('/api/auth/login', {
      method: 'POST',
      body: { correo, password: 'secreto123', recordar: true },
    });
    expect(login.res.headers.get('set-cookie')).toMatch(/Max-Age=2592000/);
  });

  it('rechaza correos duplicados sin importar mayúsculas', async () => {
    const { correo } = await registrarNuevo();
    const r = await api('/api/auth/register', {
      method: 'POST',
      body: { nombre: 'Otra', apellido: 'Persona', correo: correo.toUpperCase(), password: 'secreto123' },
    });
    expect(r.status).toBe(409);
    expect(r.json.error).toMatchObject({ code: 'CORREO_DUPLICADO', field: 'correo' });
  });

  it('valida los campos del registro', async () => {
    const r = await api('/api/auth/register', {
      method: 'POST',
      body: { nombre: 'María', apellido: 'López', correo: 'maria.lopez', password: 'secreto123' },
    });
    expect(r.status).toBe(422);
    expect(r.json.error.field).toBe('correo');

    const corta = await api('/api/auth/register', {
      method: 'POST',
      body: { nombre: 'María', apellido: 'López', correo: 'maria2@ejemplo.com', password: '123' },
    });
    expect(corta.json.error).toMatchObject({ code: 'PASSWORD_DEBIL', field: 'password' });
  });

  it('responde igual ante contraseña incorrecta o correo inexistente', async () => {
    const { correo } = await registrarNuevo();
    const mala = await api('/api/auth/login', { method: 'POST', body: { correo, password: 'incorrecta' } });
    const inexistente = await api('/api/auth/login', {
      method: 'POST',
      body: { correo: 'nadie@ejemplo.com', password: 'incorrecta' },
    });
    expect(mala.status).toBe(401);
    expect(inexistente.status).toBe(401);
    expect(mala.json).toEqual(inexistente.json);
  });

  it('impide entrar como guía con una cuenta de participante', async () => {
    const { correo } = await registrarNuevo();
    const r = await api('/api/auth/login', {
      method: 'POST',
      body: { correo, password: 'secreto123', perfil: 'guia' },
    });
    expect(r.status).toBe(403);
    expect(r.json.error.code).toBe('PERFIL_NO_AUTORIZADO');
  });

  it('permite al guía sembrado entrar a su panel', async () => {
    const r = await api('/api/auth/login', {
      method: 'POST',
      body: { correo: 'ana.torres@rutasagrada.mx', password: 'RutaSagrada2026', perfil: 'guia' },
    });
    expect(r.status).toBe(200);
    expect(r.json.participante).toMatchObject({ tipo: 'GUIA', calificacionPromedio: 4.5 });
    expect(r.json.redirect).toBe('/guia.html');
  });

  it('rechaza sesiones ausentes, alteradas o de cuentas dadas de baja', async () => {
    expect((await api('/api/auth/me')).status).toBe(401);
    expect((await api('/api/auth/me', { cookie: 'session=abc.def.ghi' })).status).toBe(401);

    const { cookie, participante } = await registrarNuevo();
    await env.DB.prepare('UPDATE participante SET activo = 0 WHERE id_participante = ?')
      .bind(participante.idParticipante)
      .run();
    const me = await api('/api/auth/me', { cookie });
    expect(me.status).toBe(401);
    expect(me.json.error.code).toBe('SESION_INVALIDA');
  });

  it('bloquea peticiones de formulario de otro origen (CSRF) y cuerpos que no son JSON', async () => {
    const res = await exports.default.fetch(
      new Request(`${BASE}/api/auth/login`, {
        method: 'POST',
        headers: { origin: 'https://sitio-malicioso.example', 'content-type': 'application/x-www-form-urlencoded' },
        body: 'correo=a%40b.com&password=x',
      }),
    );
    expect(res.status).toBe(403);

    // Un logout (POST sin cuerpo) desde otro sitio tampoco pasa.
    const logoutAjeno = await exports.default.fetch(
      new Request(`${BASE}/api/auth/logout`, { method: 'POST', headers: { origin: 'https://sitio-malicioso.example' } }),
    );
    expect(logoutAjeno.status).toBe(403);

    const textoPlano = await exports.default.fetch(
      new Request(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/xml' }, body: '<x/>' }),
    );
    expect(textoPlano.status).toBe(415);
  });
});

describe('catálogo de tours', () => {
  it('lista los tours abiertos con guía, calificación y lugares', async () => {
    const r = await api('/api/tours');
    expect(r.status).toBe(200);
    const codigos = r.json.tours.map((t) => t.codigo);
    expect(codigos).toContain('TOUR-0042');
    expect(codigos).not.toContain('TOUR-0031'); // completado
    const fechas = r.json.tours.map((t) => t.fechaHora);
    expect([...fechas].sort()).toEqual(fechas);

    const guerreros = r.json.tours.find((t) => t.codigo === 'TOUR-0042');
    expect(guerreros.guia).toMatchObject({ nombre: 'Ana Torres', iniciales: 'AT', calificacionPromedio: 4.5 });
    expect(guerreros.lugaresDisponibles).toBe(20);
    expect(guerreros.inscrito).toBe(false);
  });

  it('filtra por categoría y búsqueda de texto (con comodines escapados)', async () => {
    const astro = await api('/api/tours?categoria=Astronom%C3%ADa');
    expect(astro.json.tours.map((t) => t.codigo)).toEqual(['TOUR-0045']);

    const cenote = await api('/api/tours?q=cenote');
    expect(cenote.json.tours.map((t) => t.codigo)).toEqual(['TOUR-0043']);

    expect((await api('/api/tours?q=%25')).json.tours).toEqual([]);
    expect((await api('/api/tours?categoria=Gastronom%C3%ADa')).status).toBe(422);
  });

  it('muestra el detalle con la ruta ordenada', async () => {
    const r = await api(`/api/tours/${TOUR_GUIADO}`);
    expect(r.status).toBe(200);
    expect(r.json.tour.paradas.map((p) => p.zona.nombre)).toEqual(['Templo de los Guerreros', 'El Castillo']);
    expect((await api('/api/tours/no-existe')).status).toBe(404);
  });
});

describe('inscripción a tours', () => {
  it('inscribe, marca el tour como inscrito y lo agrega a "mis inscripciones"', async () => {
    const { cookie } = await registrarNuevo();
    const antes = (await api('/api/tours')).json.tours.find((t) => t.idTour === TOUR_GUIADO).lugaresDisponibles;

    const r = await api(`/api/tours/${TOUR_GUIADO}/inscripciones`, {
      method: 'POST',
      cookie,
      body: { idioma: 'en', modalidad: 'CON_GUIA', recordatorioActivo: false },
    });
    expect(r.status).toBe(201);
    expect(r.json.inscripcion).toMatchObject({ idioma: 'en', modalidad: 'CON_GUIA', recordatorioActivo: false });
    expect(r.json.lugaresDisponibles).toBe(antes - 1);

    const catalogo = (await api('/api/tours', { cookie })).json.tours.find((t) => t.idTour === TOUR_GUIADO);
    expect(catalogo.inscrito).toBe(true);

    const mias = await api('/api/me/inscripciones', { cookie });
    expect(mias.json.inscripciones.map((i) => i.tour.idTour)).toEqual([TOUR_GUIADO]);

    const otraVez = await api(`/api/tours/${TOUR_GUIADO}/inscripciones`, {
      method: 'POST',
      cookie,
      body: { idioma: 'es', modalidad: 'CON_GUIA' },
    });
    expect(otraVez.status).toBe(409);
    expect(otraVez.json.error.code).toBe('YA_INSCRITO');
  });

  it('exige sesión', async () => {
    const r = await api(`/api/tours/${TOUR_GUIADO}/inscripciones`, {
      method: 'POST',
      body: { idioma: 'es', modalidad: 'CON_GUIA' },
    });
    expect(r.status).toBe(401);
  });

  it('valida modalidad, idioma y estado del tour', async () => {
    const { cookie } = await registrarNuevo();
    const sinGuia = await api(`/api/tours/${TOUR_CAPACIDAD_2}/inscripciones`, {
      method: 'POST',
      cookie,
      body: { idioma: 'es', modalidad: 'CON_GUIA' },
    });
    expect(sinGuia.status).toBe(422);
    expect(sinGuia.json.error).toMatchObject({ code: 'MODALIDAD_SIN_GUIA', field: 'modalidad' });

    const idioma = await api(`/api/tours/${TOUR_GUIADO}/inscripciones`, {
      method: 'POST',
      cookie,
      body: { idioma: 'fr', modalidad: 'CON_GUIA' },
    });
    expect(idioma.json.error.field).toBe('idioma');

    const completado = await api(`/api/tours/${TOUR_COMPLETADO}/inscripciones`, {
      method: 'POST',
      cookie,
      body: { idioma: 'es', modalidad: 'CON_GUIA' },
    });
    expect(completado.json.error.code).toBe('TOUR_COMPLETADO');
  });

  it('impide al guía inscribirse a su propio tour', async () => {
    const login = await api('/api/auth/login', {
      method: 'POST',
      body: { correo: 'ana.torres@rutasagrada.mx', password: 'RutaSagrada2026' },
    });
    const r = await api(`/api/tours/${TOUR_GUIADO}/inscripciones`, {
      method: 'POST',
      cookie: cookieDe(login.res),
      body: { idioma: 'es', modalidad: 'CON_GUIA' },
    });
    expect(r.json.error.code).toBe('GUIA_DEL_TOUR');
  });

  it('ante peticiones simultáneas nunca excede la capacidad', async () => {
    // Se crea un tour de capacidad 2 sólo para esta prueba.
    const idTour = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO tour (id_tour, codigo, titulo, categoria, fecha_hora, duracion_min, capacidad, nombre_grupo)
       VALUES (?, ?, 'Tour concurrente', 'Historia', '2026-12-20T15:00:00Z', 30, 2, 'Grupo Carrera')`,
    )
      .bind(idTour, `TOUR-C${contador++}`)
      .run();

    const cuentas = await Promise.all(Array.from({ length: 6 }, () => registrarNuevo()));
    const respuestas = await Promise.all(
      cuentas.map(({ cookie }) =>
        api(`/api/tours/${idTour}/inscripciones`, {
          method: 'POST',
          cookie,
          body: { idioma: 'es', modalidad: 'SIN_GUIA' },
        }),
      ),
    );

    const exitos = respuestas.filter((r) => r.status === 201);
    const llenos = respuestas.filter((r) => r.json?.error?.code === 'TOUR_LLENO');
    expect(exitos).toHaveLength(2);
    expect(llenos).toHaveLength(4);

    const { total } = await env.DB.prepare('SELECT COUNT(*) AS total FROM inscripcion WHERE id_tour = ?')
      .bind(idTour)
      .first();
    expect(total).toBe(2);
  });
});

describe('recorrido en vivo — «Ir a la siguiente parada»', () => {
  const ANA = '11111111-1111-4111-8111-000000000001';

  /** Crea un tour EN_VIVO con una ruta sobre las zonas indicadas (1 Castillo, 2 Pelota CON_GUIA, 3 Templo). */
  async function crearTourEnVivo({ guia = ANA, zonas = [1, 3, 2] } = {}) {
    const idTour = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO tour (id_tour, codigo, titulo, categoria, fecha_hora, duracion_min, capacidad, nombre_grupo, estado, id_guia)
         VALUES (?, ?, 'Tour en vivo de prueba', 'Historia', '2026-11-26T15:00:00Z', 90, 20, 'Grupo Prueba', 'EN_VIVO', ?)`,
      ).bind(idTour, `TOUR-V${contador++}`, guia),
      ...zonas.map((z, i) =>
        env.DB.prepare('INSERT INTO parada_ruta (id_tour, orden, id_zona) VALUES (?, ?, ?)').bind(idTour, i + 1, z),
      ),
    ]);
    return idTour;
  }

  async function inscritoEn(idTour, modalidad = 'CON_GUIA') {
    const cuenta = await registrarNuevo();
    const r = await api(`/api/tours/${idTour}/inscripciones`, {
      method: 'POST',
      cookie: cuenta.cookie,
      body: { idioma: 'es', modalidad },
    });
    expect(r.status).toBe(201);
    return cuenta;
  }

  const avanzar = (idTour, cookie, paradaActual) =>
    api(`/api/tours/${idTour}/recorrido/siguiente`, { method: 'POST', cookie, body: { paradaActual } });

  it('muestra el recorrido en vivo y avanza parada por parada hasta el final', async () => {
    const idTour = await crearTourEnVivo();
    const { cookie, participante } = await inscritoEn(idTour);

    const inicial = await api('/api/me/recorrido', { cookie });
    expect(inicial.json.recorrido.tour.idTour).toBe(idTour);
    expect(inicial.json.recorrido.inscripcion).toMatchObject({ paradaActual: null, progresoPorcentaje: 0 });
    expect(inicial.json.recorrido.siguiente.zona.nombre).toBe('El Castillo');

    const pasos = [];
    let actual = null;
    for (let n = 0; n < 3; n++) {
      const r = await avanzar(idTour, cookie, actual);
      expect(r.status).toBe(200);
      actual = r.json.recorrido.inscripcion.paradaActual;
      pasos.push([actual, r.json.recorrido.inscripcion.progresoPorcentaje, r.json.recorrido.siguiente?.zona.nombre ?? null]);
    }
    expect(pasos).toEqual([
      [1, 33, 'Templo de los Guerreros'],
      [2, 67, 'Gran Juego de Pelota'],
      [3, 100, null],
    ]);

    const fin = await avanzar(idTour, cookie, 3);
    expect(fin.status).toBe(409);
    expect(fin.json.error.code).toBe('RECORRIDO_TERMINADO');

    const avatar = await env.DB.prepare(
      'SELECT a.id_zona, a.estado_conexion FROM avatar a WHERE a.id_participante = ?',
    ).bind(participante.idParticipante).first();
    expect(avatar).toEqual({ id_zona: 2, estado_conexion: 'EN_RECORRIDO' });
  });

  it('no se salta paradas ante clics dobles ni vistas desactualizadas', async () => {
    const idTour = await crearTourEnVivo();
    const { cookie } = await inscritoEn(idTour);

    const [a, b] = await Promise.all([avanzar(idTour, cookie, null), avanzar(idTour, cookie, null)]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect([a, b].find((r) => r.status === 409).json.error.code).toBe('RECORRIDO_DESACTUALIZADO');

    const estado = await api('/api/me/recorrido', { cookie });
    expect(estado.json.recorrido.inscripcion.paradaActual).toBe(1);

    const vieja = await avanzar(idTour, cookie, null);
    expect(vieja.json.error.code).toBe('RECORRIDO_DESACTUALIZADO');
  });

  it('aplica las reglas de acceso de cada zona', async () => {
    // Sin guía, la segunda parada (Gran Juego de Pelota) exige ir acompañado de un guía.
    const idTour = await crearTourEnVivo({ guia: null, zonas: [1, 2] });
    const { cookie } = await inscritoEn(idTour, 'SIN_GUIA');
    expect((await avanzar(idTour, cookie, null)).status).toBe(200);
    const denegado = await avanzar(idTour, cookie, 1);
    expect(denegado.status).toBe(403);
    expect(denegado.json.error.code).toBe('ACCESO_DENEGADO');
    expect((await api('/api/me/recorrido', { cookie })).json.recorrido.inscripcion.paradaActual).toBe(1);
  });

  it('rechaza tours que no están en vivo, no inscritos y sin sesión', async () => {
    const { cookie } = await registrarNuevo();
    expect((await api('/api/me/recorrido', { cookie })).json.recorrido).toBeNull();

    const r = await api(`/api/tours/${TOUR_GUIADO}/inscripciones`, {
      method: 'POST',
      cookie,
      body: { idioma: 'es', modalidad: 'CON_GUIA' },
    });
    expect(r.status).toBe(201);
    expect((await avanzar(TOUR_GUIADO, cookie, null)).json.error.code).toBe('TOUR_NO_EN_VIVO');

    const idTour = await crearTourEnVivo();
    expect((await avanzar(idTour, cookie, null)).json.error.code).toBe('NO_INSCRITO');
    expect((await avanzar(idTour, undefined, null)).status).toBe(401);
  });
});

describe('perfil, valoraciones, estadísticas, mensajes y hallazgos', () => {
  it('actualiza perfil y color de avatar del participante autenticado', async () => {
    const { cookie } = await registrarNuevo();
    const r = await api('/api/auth/me', {
      method: 'PATCH',
      cookie,
      body: {
        nombre: 'Elena',
        apellido: 'Vargas',
        idioma: 'en',
        subtitulosActivos: true,
        colorHex: '#2F6B5A',
      },
    });
    expect(r.status).toBe(200);
    expect(r.json.participante).toMatchObject({
      nombre: 'Elena',
      apellido: 'Vargas',
      idioma: 'en',
      subtitulosActivos: true,
    });
    expect(r.json.participante.avatar.colorHex).toBe('#2F6B5A');
  });

  it('emite valoración (única por tour) y consulta estadísticas', async () => {
    const { cookie } = await registrarNuevo();
    const v1 = await api(`/api/tours/${TOUR_COMPLETADO}/valoracion`, {
      method: 'POST',
      cookie,
      body: { puntuacion: 5 },
    });
    expect(v1.status).toBe(201);
    expect(v1.json.valoracion.puntuacion).toBe(5);

    const dup = await api(`/api/tours/${TOUR_COMPLETADO}/valoracion`, {
      method: 'POST',
      cookie,
      body: { puntuacion: 4 },
    });
    expect(dup.status).toBe(409);
    expect(dup.json.error.code).toBe('YA_VALORADO');

    const est = await api('/api/me/estadisticas', { cookie });
    expect(est.status).toBe(200);
    expect(est.json.estadisticas).toMatchObject({ totalResenas: 1, valoracionPromedio: 5 });
  });

  it('envía y lista mensajes del tour y registra hallazgos con puntos', async () => {
    const idTour = '33333333-3333-4333-8333-000000000001'; // EN_VIVO con 3 paradas
    const { cookie } = await registrarNuevo();
    await api(`/api/tours/${idTour}/inscripciones`, {
      method: 'POST',
      cookie,
      body: { idioma: 'es', modalidad: 'CON_GUIA' },
    });

    const msg = await api(`/api/tours/${idTour}/mensajes`, {
      method: 'POST',
      cookie,
      body: { contenido: '¡Qué vista de El Castillo!' },
    });
    expect(msg.status).toBe(201);
    const lista = await api(`/api/tours/${idTour}/mensajes`, { cookie });
    expect(lista.status).toBe(200);
    expect(lista.json.mensajes.some((m) => m.contenido === '¡Qué vista de El Castillo!')).toBe(true);

    // Avanza a parada 1 y registra un hallazgo
    await api(`/api/tours/${idTour}/recorrido/siguiente`, {
      method: 'POST',
      cookie,
      body: { paradaActual: null },
    });
    const h = await api(`/api/tours/${idTour}/hallazgos`, {
      method: 'POST',
      cookie,
      body: { puntosOtorgados: 75 },
    });
    expect(h.status).toBe(201);
    expect(h.json.hallazgo.puntosOtorgados).toBe(75);
    expect(h.json.puntos).toBe(75);
  });
});

describe('panel administrativo del guía (/api/admin)', () => {
  async function loginGuia() {
    const r = await api('/api/auth/login', {
      method: 'POST',
      body: { correo: 'sofia.ramirez@rutasagrada.mx', password: 'RutaSagrada2026', perfil: 'guia' },
    });
    expect(r.status).toBe(200);
    return { cookie: cookieDe(r.res), guia: r.json.participante };
  }

  it('restringe /api/admin exclusivamente a cuentas GUIA', async () => {
    expect((await api('/api/admin/resumen')).status).toBe(401);
    const { cookie } = await registrarNuevo();
    expect((await api('/api/admin/resumen', { cookie })).status).toBe(403);
    expect((await api('/api/admin/zonas', { cookie })).status).toBe(403);
  });

  it('administra participantes, roles de avatar y baja lógica', async () => {
    const { cookie, guia } = await loginGuia();

    const lista = await api('/api/admin/participantes', { cookie });
    expect(lista.status).toBe(200);
    expect(lista.json.participantes.length).toBeGreaterThan(0);

    const correo = `admin-p${Date.now()}@ejemplo.com`;

    // No hay contraseña por defecto: el guía debe asignar una.
    const sinPassword = await api('/api/admin/participantes', {
      method: 'POST',
      cookie,
      body: { nombreCompleto: 'Lucía Méndez', correo, rol: 'FOTOGRAFO', idZona: 1 },
    });
    expect(sinPassword.status).toBe(422);
    expect(sinPassword.json.error).toMatchObject({ code: 'PASSWORD_DEBIL', field: 'password' });

    const creado = await api('/api/admin/participantes', {
      method: 'POST',
      cookie,
      body: { nombreCompleto: 'Lucía Méndez', correo, password: 'inicial-segura-1', rol: 'FOTOGRAFO', idZona: 1 },
    });
    expect(creado.status).toBe(201);

    const loginNuevo = await api('/api/auth/login', {
      method: 'POST',
      body: { correo, password: 'inicial-segura-1' },
    });
    expect(loginNuevo.status).toBe(200);
    expect(creado.json.participante.avatar.rol).toBe('FOTOGRAFO');
    expect(creado.json.participante.idZona).toBe(1);

    const idNuevo = creado.json.participante.idParticipante;
    const editado = await api(`/api/admin/participantes/${idNuevo}`, {
      method: 'PATCH',
      cookie,
      body: { nombre: 'Lucía Elena', rol: 'EXPLORADOR', idZona: 3 },
    });
    expect(editado.status).toBe(200);
    expect(editado.json.participante.nombre).toBe('Lucía Elena');
    expect(editado.json.participante.avatar.rol).toBe('EXPLORADOR');
    expect(editado.json.participante.idZona).toBe(3);

    const baja = await api(`/api/admin/participantes/${idNuevo}`, { method: 'DELETE', cookie });
    expect(baja.status).toBe(204);

    // No permite darse de baja a sí mismo
    const autoBaja = await api(`/api/admin/participantes/${guia.idParticipante}`, { method: 'DELETE', cookie });
    expect(autoBaja.status).toBe(409);
    expect(autoBaja.json.error.code).toBe('AUTO_BAJA_PROHIBIDA');
  });

  it('administra zonas geográficas (alta, unicidad y configuración de permisos)', async () => {
    const { cookie } = await loginGuia();

    const nombreZona = `Observatorio El Caracol ${Date.now()}`;
    const creada = await api('/api/admin/zonas', {
      method: 'POST',
      cookie,
      body: { nombre: nombreZona, capacidadMax: 18, accesoMinimo: 'CON_GUIA', nivelMinimo: 2, estado: 'DISPONIBLE' },
    });
    expect(creada.status).toBe(201);
    const idZona = creada.json.zona.idZona;

    const duplicada = await api('/api/admin/zonas', {
      method: 'POST',
      cookie,
      body: { nombre: nombreZona, capacidadMax: 10 },
    });
    expect(duplicada.status).toBe(409);
    expect(duplicada.json.error.code).toBe('ZONA_DUPLICADA');

    const editada = await api(`/api/admin/zonas/${idZona}`, {
      method: 'PATCH',
      cookie,
      body: { capacidadMax: 24, accesoMinimo: 'SOLO_GUIAS', estado: 'MANTENIMIENTO' },
    });
    expect(editada.status).toBe(200);
    expect(editada.json.zona).toMatchObject({
      capacidadMax: 24,
      accesoMinimo: 'SOLO_GUIAS',
      estado: 'MANTENIMIENTO',
    });
  });

  it('crea y supervisa tours, consulta resumen y sincroniza nodos de la red', async () => {
    const { cookie } = await loginGuia();

    const nuevo = await api('/api/admin/tours', {
      method: 'POST',
      cookie,
      body: {
        titulo: 'Amanecer en Chichén Itzá',
        categoria: 'Astronomía',
        fechaHora: '2026-12-28T12:00:00Z',
        duracionMin: 75,
        capacidad: 15,
        nombreGrupo: 'Grupo Sol',
        zonas: [1, 3],
        idNodo: 'mx-cdmx',
      },
    });
    expect(nuevo.status).toBe(201);
    const idTour = nuevo.json.tour.idTour;
    expect(nuevo.json.tour.paradas).toHaveLength(2);

    const enVivo = await api(`/api/admin/tours/${idTour}`, {
      method: 'PATCH',
      cookie,
      body: { estado: 'EN_VIVO' },
    });
    expect(enVivo.status).toBe(200);
    expect(enVivo.json.tour.estado).toBe('EN_VIVO');

    const resumen = await api('/api/admin/resumen', { cookie });
    expect(resumen.status).toBe(200);
    expect(resumen.json.resumen.zonasTotales).toBeGreaterThanOrEqual(4);

    const red = await api('/api/admin/nodos', { cookie });
    expect(red.status).toBe(200);
    expect(red.json.nodos).toHaveLength(4);
    expect(red.json.nodos.find((n) => n.idNodo === 'mx-cdmx').pares).toEqual(
      expect.arrayContaining(['us-mia', 'br-sao', 'es-mad']),
    );

    const sync = await api('/api/admin/nodos/mx-cdmx/sincronizar', { method: 'POST', cookie });
    expect(sync.status).toBe(200);
    expect(sync.json.nodo.idNodo).toBe('mx-cdmx');
  });
});
