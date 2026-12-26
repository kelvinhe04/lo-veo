// A los servidores de GitHub YouTube no les dice si un video se puede insertar, así que algún tráiler bloqueado se cuela.
// Esto se corre de vez en cuando desde una conexión de casa, con los datos publicados en public/data, y anota los que no corren.
//
//   node tools/revisar-trailers.mjs
import { writeFile } from 'node:fs/promises';
import { NO_CORREN, opciones, seInserta } from './trailers.mjs';
import { enParalelo, leer, log } from './util.mjs';

const listas = await Promise.all(['anime', 'anime-mas', 'drama', 'peliculas', 'series'].map((n) => leer(`${n}.json`, { titulos: [] })));
const titulos = new Map(listas.flatMap((l) => l.titulos).map((t) => [`${t.k}:${t.id}`, t]));
const cola = Object.entries((await leer('trailers.json', { t: {} })).t).filter(([, [id]]) => id);
let malos = 0;
let sinRespuesta = 0;
const probar = async (id) => {
  const r = NO_CORREN.has(id) ? false : await seInserta(id);
  if (r === false) NO_CORREN.add(id);
  if (r === undefined) sinRespuesta++;
  return r;
};
await enParalelo(cola, 8, async ([clave, [id]]) => {
  if ((await probar(id)) !== false) return;
  malos++;
  // El siguiente que elegiría el recolector también tiene que servir.
  for (const otro of await opciones(titulos.get(clave) ?? {})) if (otro !== id && (await probar(otro)) !== false) break;
});
await writeFile(new URL('../datos/trailers-no-corren.json', import.meta.url), `${JSON.stringify([...NO_CORREN].sort(), null, 0)}\n`);
log(`${cola.length} tráilers revisados: ${malos} no corren, ${sinRespuesta} sin respuesta. En la lista hay ${NO_CORREN.size}.`);
