// A los servidores de GitHub YouTube no les dice si un video se puede insertar, así que algún tráiler bloqueado se cuela.
// Esto se corre de vez en cuando desde una conexión de casa, con los datos publicados en public/data: busca los que falten,
// repasa los que hay y anota los que no corren.
//
//   node tools/revisar-trailers.mjs
import { writeFile } from 'node:fs/promises';
import { NO_CORREN, opciones, recolectarTrailers, seInserta } from './trailers.mjs';
import { enParalelo, leer, log } from './util.mjs';

const listas = await Promise.all(['anime', 'anime-mas', 'drama', 'drama-mas', 'peliculas', 'series'].map((n) => leer(`${n}.json`, { titulos: [] })));
const anchas = await leer('fondos.json', {});
const titulos = new Map(listas.flatMap((l) => l.titulos).map((t) => [`${t.k}:${t.id}`, { ...t, fondo: t.fondo ?? anchas[`${t.k}:${t.id}`] }]));
const antes = Object.entries((await leer('trailers.json', { t: {} })).t).filter(([, [id]]) => id);
const guardar = () => writeFile(new URL('../datos/trailers-no-corren.json', import.meta.url), `${JSON.stringify([...NO_CORREN].sort(), null, 0)}\n`);
await recolectarTrailers([...titulos.values()], 30);
await guardar();
let malos = 0;
let sinRespuesta = 0;
const probar = async (id) => {
  const r = NO_CORREN.has(id) ? false : await seInserta(id);
  if (r === false) NO_CORREN.add(id);
  if (r === undefined) sinRespuesta++;
  return r;
};
await enParalelo(antes, 8, async ([clave, [id]]) => {
  if ((await probar(id)) !== false) return;
  malos++;
  // El siguiente que elegiría el recolector también tiene que servir.
  for (const otro of await opciones(titulos.get(clave) ?? {})) if (otro !== id && (await probar(otro)) !== false) break;
});
await guardar();
log(`${antes.length} tráilers repasados: ${malos} no corren, ${sinRespuesta} sin respuesta. En la lista hay ${NO_CORREN.size}.`);
