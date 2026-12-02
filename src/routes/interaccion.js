import { Hono } from 'hono';
import { requireAuth } from '../middleware/auth.js';
import * as interaccionService from '../services/interaccionService.js';
import { leerJson } from './json.js';

export const interaccion = new Hono();

interaccion.post('/tours/:id/valoracion', requireAuth, async (c) => {
  const valoracion = await interaccionService.valorar(
    c.env.DB, c.get('sesion'), c.req.param('id'), await leerJson(c),
  );
  return c.json({ valoracion }, 201);
});

interaccion.get('/me/estadisticas', requireAuth, async (c) => {
  const estadisticas = await interaccionService.estadisticas(c.env.DB, c.get('sesion'));
  return c.json({ estadisticas });
});

interaccion.get('/tours/:id/mensajes', requireAuth, async (c) => {
  const mensajes = await interaccionService.listarMensajes(c.env.DB, c.req.param('id'));
  return c.json({ mensajes });
});

interaccion.post('/tours/:id/mensajes', requireAuth, async (c) => {
  const mensaje = await interaccionService.enviarMensaje(
    c.env.DB,
    c.get('sesion'),
    c.req.param('id'),
    await leerJson(c),
  );
  return c.json({ mensaje }, 201);
});

interaccion.post('/tours/:id/hallazgos', requireAuth, async (c) => {
  const resultado = await interaccionService.registrarHallazgo(
    c.env.DB,
    c.get('sesion'),
    c.req.param('id'),
    await leerJson(c),
  );
  return c.json(resultado, 201);
});
