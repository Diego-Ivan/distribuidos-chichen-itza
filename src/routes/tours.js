import { Hono } from 'hono';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import * as tourService from '../services/tourService.js';
import { leerJson } from './json.js';

export const tours = new Hono();

tours.get('/', optionalAuth, async (c) => {
  const lista = await tourService.listar(
    c.env.DB,
    { categoria: c.req.query('categoria'), q: c.req.query('q') },
    c.get('sesion'),
  );
  return c.json({ tours: lista });
});

tours.get('/:id', async (c) => {
  const tour = await tourService.detalle(c.env.DB, c.req.param('id'));
  return c.json({ tour });
});

tours.post('/:id/inscripciones', requireAuth, async (c) => {
  const inscripcion = await tourService.inscribir(
    c.env.DB,
    c.get('sesion'),
    c.req.param('id'),
    await leerJson(c),
  );
  return c.json(
    { inscripcion, lugaresDisponibles: inscripcion.tour.lugaresDisponibles() },
    201,
  );
});

tours.post('/:id/recorrido/siguiente', requireAuth, async (c) => {
  const inscripcion = await tourService.avanzarParada(
    c.env.DB,
    c.get('sesion'),
    c.req.param('id'),
    await leerJson(c),
  );
  return c.json({ recorrido: tourService.recorridoJSON(inscripcion) });
});

export const me = new Hono();

me.get('/recorrido', requireAuth, async (c) => {
  const inscripcion = await tourService.recorridoEnVivo(c.env.DB, c.get('sesion'));
  return c.json({ recorrido: inscripcion ? tourService.recorridoJSON(inscripcion) : null });
});

me.get('/inscripciones', requireAuth, async (c) => {
  const inscripciones = await tourService.misInscripciones(c.env.DB, c.get('sesion'));
  return c.json({ inscripciones });
});
