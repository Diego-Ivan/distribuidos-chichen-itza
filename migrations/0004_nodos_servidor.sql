-- Red de nodos servidores (infraestructura, no datos de ejemplo).
-- Se requieren en todo entorno: cada avatar nuevo se sincroniza con 'mx-cdmx'.
-- Antes vivían en 0002_seed.sql; INSERT OR IGNORE vuelve inocua esta migración
-- en bases que ya los cargaron por esa vía.

INSERT OR IGNORE INTO nodo_servidor (id_nodo, region, latencia_ms, carga_porcentaje, estado) VALUES
  ('mx-cdmx', 'Ciudad de México', 18, 62, 'OPERATIVO'),
  ('us-mia',  'Miami',            42, 48, 'OPERATIVO'),
  ('br-sao',  'São Paulo',        87, 76, 'CARGA_ALTA'),
  ('es-mad',  'Madrid',          114, 34, 'OPERATIVO');

INSERT OR IGNORE INTO nodo_colabora (id_nodo, id_nodo_par) VALUES
  ('mx-cdmx', 'us-mia'), ('us-mia', 'mx-cdmx'),
  ('mx-cdmx', 'br-sao'), ('br-sao', 'mx-cdmx'),
  ('mx-cdmx', 'es-mad'), ('es-mad', 'mx-cdmx');
