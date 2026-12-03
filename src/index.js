/**
 * RutaSagrada — Worker de Cloudflare (capa lógica).
 *
 * Arquitectura de tres capas:
 *   Presentación  public/ (HTML, CSS, jQuery): Workers Static Assets la sirve
 *                 sin ejecutar este código.
 *   Lógica        este Worker: rutas → servicios → modelo de dominio → repositorios.
 *                 Sólo atiende /api/* (assets.run_worker_first en wrangler.jsonc).
 *   Datos         Cloudflare D1 (binding DB).
 */
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { csrf } from 'hono/csrf';
import { DomainError } from './model/errors.js';
import { admin } from './routes/admin.js';
import { auth } from './routes/auth.js';
import { me, tours } from './routes/tours.js';
import { interaccion } from './routes/interaccion.js';

const app = new Hono();

app.use('/api/*', csrf());
app.use('/api/*', async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
});

app.route('/api/auth', auth);
app.route('/api/tours', tours);
app.route('/api/me', me);
app.route('/api/admin', admin);
app.route('/api', interaccion);   // /api/tours/:id/(valoracion|mensajes|hallazgos) y /api/me/estadisticas

app.notFound((c) =>
  c.json({ error: { code: 'NO_ENCONTRADO', message: 'La ruta solicitada no existe.' } }, 404),
);

app.onError((err, c) => {
  if (err instanceof DomainError) {
    return c.json({ error: err.toJSON() }, /** @type {any} */ (err.status));
  }
  if (err instanceof HTTPException) {
    const status = err.status;
    const code = status === 403 ? 'ORIGEN_NO_PERMITIDO' : 'ERROR_HTTP';
    return c.json({ error: { code, message: err.message || 'Petición rechazada.' } }, status);
  }
  console.error(
    JSON.stringify({
      message: 'error no controlado',
      method: c.req.method,
      path: c.req.path,
      error: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    }),
  );
  return c.json({ error: { code: 'ERROR_INTERNO', message: 'Ocurrió un error inesperado.' } }, 500);
});

export default app;
