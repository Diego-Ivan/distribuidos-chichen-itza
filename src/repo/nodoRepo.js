import { NodoServidor } from '../model/NodoServidor.js';

/**
 * Carga todos los nodos de la red distribuida, reconstruyendo la asociación
 * reflexiva "colabora" (nodo_colabora) y las métricas de avatares/tours en cada nodo.
 * @param {D1Database} db
 * @returns {Promise<Array<{ nodo: NodoServidor, avataresConectados: number, toursAlojados: number }>>}
 */
export async function listar(db) {
  const [resNodos, resPares] = await db.batch([
    db.prepare(
      `SELECT n.id_nodo, n.region, n.latencia_ms, n.carga_porcentaje, n.estado,
              (SELECT COUNT(*) FROM avatar a WHERE a.id_nodo = n.id_nodo) AS avatares_conectados,
              (SELECT COUNT(*) FROM tour t WHERE t.id_nodo = n.id_nodo AND t.estado <> 'COMPLETADO') AS tours_alojados
       FROM nodo_servidor n
       ORDER BY n.latencia_ms`,
    ),
    db.prepare(`SELECT id_nodo, id_nodo_par FROM nodo_colabora`),
  ]);

  /** @type {Map<string, { nodo: NodoServidor, avataresConectados: number, toursAlojados: number }>} */
  const mapa = new Map();
  for (const f of resNodos.results) {
    const nodo = new NodoServidor({
      idNodo: String(f.id_nodo),
      region: String(f.region),
      latenciaMs: Number(f.latencia_ms),
      cargaPorcentaje: Number(f.carga_porcentaje),
      estado: String(f.estado),
    });
    mapa.set(nodo.idNodo, {
      nodo,
      avataresConectados: Number(f.avatares_conectados ?? 0),
      toursAlojados: Number(f.tours_alojados ?? 0),
    });
  }

  for (const e of resPares.results) {
    const a = mapa.get(String(e.id_nodo))?.nodo;
    const b = mapa.get(String(e.id_nodo_par))?.nodo;
    if (a && b && a !== b) a.agregarPar(b);
  }

  return [...mapa.values()];
}

/**
 * Busca un nodo por su ID con sus pares cargados.
 * @param {D1Database} db
 * @param {string} idNodo
 */
export async function buscarPorId(db, idNodo) {
  const todos = await listar(db);
  return todos.find((item) => item.nodo.idNodo === idNodo) ?? null;
}
