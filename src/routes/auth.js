import { Hono } from 'hono';
import { requireAuth } from '../middleware/auth.js';
import { clearSession, issueSession, readSession } from '../security/session.js';
import * as authService from '../services/authService.js';
import { leerJson } from './json.js';

export const auth = new Hono();

auth.post('/register', async (c) => {
  const participante = await authService.registrar(c.env.DB, await leerJson(c));
  await issueSession(c, participante, false);
  return c.json({ participante, redirect: '/participante.html' }, 201);
});

auth.post('/login', async (c) => {
  const datos = await leerJson(c);
  const { participante, redirect } = await authService.autenticar(c.env.DB, datos);
  await issueSession(c, participante, datos.recordar === true);
  return c.json({ participante, redirect });
});

auth.post('/logout', async (c) => {
  const sesion = await readSession(c);
  if (sesion) await authService.cerrarSesion(c.env.DB, sesion.sub);
  clearSession(c);
  return c.body(null, 204);
});

auth.get('/me', requireAuth, async (c) => {
  const participante = await authService.obtenerCuentaActiva(c.env.DB, c.get('sesion').sub);
  return c.json({ participante });
});

auth.patch('/me', requireAuth, async (c) => {
  const participante = await authService.actualizarPerfil(
    c.env.DB,
    c.get('sesion').sub,
    await leerJson(c),
  );
  return c.json({ participante });
});
