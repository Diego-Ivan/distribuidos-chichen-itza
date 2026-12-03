import { Hono } from 'hono';
import { requireAuth, requireTipo } from '../middleware/auth.js';
import { TipoParticipante } from '../model/enums.js';
import * as adminService from '../services/adminService.js';
import { leerJson } from './json.js';

export const admin = new Hono();

// Todas las rutas de administración exigen sesión válida y tipo GUIA.
admin.use('*', requireAuth, requireTipo(TipoParticipante.GUIA));

admin.get('/resumen', async (c) => {
  const resumen = await adminService.resumen(c.env.DB, c.get('sesion'));
  return c.json({ resumen });
});

// ── Participantes y roles de avatar ────────────────────────────────────────

admin.get('/participantes', async (c) => {
  const participantes = await adminService.listarParticipantes(c.env.DB, c.get('sesion'), {
    q: c.req.query('q'),
    rol: c.req.query('rol'),
  });
  return c.json({ participantes });
});

admin.post('/participantes', async (c) => {
  const participante = await adminService.crearParticipante(c.env.DB, c.get('sesion'), await leerJson(c));
  return c.json({ participante }, 201);
});

admin.patch('/participantes/:id', async (c) => {
  const participante = await adminService.editarParticipante(
    c.env.DB,
    c.get('sesion'),
    c.req.param('id'),
    await leerJson(c),
  );
  return c.json({ participante });
});

admin.delete('/participantes/:id', async (c) => {
  await adminService.eliminarParticipante(c.env.DB, c.get('sesion'), c.req.param('id'));
  return c.body(null, 204);
});

// ── Zonas geográficas y permisos ───────────────────────────────────────────

admin.get('/zonas', async (c) => {
  const zonas = await adminService.listarZonas(c.env.DB, c.get('sesion'));
  return c.json({ zonas });
});

admin.post('/zonas', async (c) => {
  const zona = await adminService.crearZona(c.env.DB, c.get('sesion'), await leerJson(c));
  return c.json({ zona }, 201);
});

admin.patch('/zonas/:id', async (c) => {
  const zona = await adminService.configurarZona(
    c.env.DB,
    c.get('sesion'),
    c.req.param('id'),
    await leerJson(c),
  );
  return c.json({ zona });
});

// ── Tours (creación y supervisión) ─────────────────────────────────────────

admin.get('/tours', async (c) => {
  const tours = await adminService.listarTours(c.env.DB, c.get('sesion'));
  return c.json({ tours });
});

admin.post('/tours', async (c) => {
  const tour = await adminService.crearTour(c.env.DB, c.get('sesion'), await leerJson(c));
  return c.json({ tour }, 201);
});

admin.patch('/tours/:id', async (c) => {
  const tour = await adminService.supervisarTour(
    c.env.DB,
    c.get('sesion'),
    c.req.param('id'),
    await leerJson(c),
  );
  return c.json({ tour });
});

// ── Red de servidores (NodoServidor) ───────────────────────────────────────

admin.get('/nodos', async (c) => {
  const red = await adminService.consultarRed(c.env.DB, c.get('sesion'));
  return c.json(red);
});

admin.post('/nodos/:id/sincronizar', async (c) => {
  const nodo = await adminService.sincronizarNodo(c.env.DB, c.get('sesion'), c.req.param('id'));
  return c.json({ nodo });
});
