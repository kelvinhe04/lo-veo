// Un tráiler que de verdad corra dentro de la página para cada título que puede salir en la portada: cualquiera de las listas principales.
import { readFile } from 'node:fs/promises';
import { DIA, UA, enParalelo, guardar, json, leer, log } from './util.mjs';

// Del resto del catálogo solo guardan imagen ancha y tráiler los mejores: un poco por debajo del corte de A en src/puntaje.ts.
const DESDE = { a: 7.9, d: 8.1, p: 7.9, s: 8.3 };
const CUENTAN = { a: ['al', 'kit', 'mal'], d: ['mdl'], p: ['imdb'], s: ['imdb'] };

// Los que YouTube no deja insertar, comprobados desde una conexión de casa con tools/revisar-trailers.mjs.
export const NO_CORREN = new Set(JSON.parse(await readFile(new URL('../datos/trailers-no-corren.json', import.meta.url), 'utf8')));

/** Si a un título del resto del catálogo la nota le alcanza para salir en la portada. */
export const alcanza = (x) => CUENTAN[x.k].some((f) => x.src[f]?.[0] >= DESDE[x.k]);

/** Dice si YouTube deja ver un video fuera de su página: los borrados, bloqueados o para mayores de 18 no corren. Sin respuesta clara, undefined. */
export async function seInserta(id) {
  const r = await fetch(`https://www.youtube.com/embed/${id}?hl=en`, {
    headers: { ...UA, Referer: 'https://kelvinhe04.github.io/' }, signal: AbortSignal.timeout(20000),
  });
  const h = await r.text();
  const estado = /previewPlayabilityStatus\\?":\{\\?"status\\?":\\?"(\w+)/.exec(h)?.[1];
  if (estado === 'OK') return true;
  if (estado === 'ERROR' || estado === 'UNPLAYABLE' || /confirm your age|age-restricted/i.test(h)) return false;
}
async function corre(id) {
  if (NO_CORREN.has(id)) return false;
  const r = await seInserta(id);
  if (r === false) NO_CORREN.add(id);
  if (r !== undefined) return r;
  // A un servidor a veces no le muestra el reproductor. La ficha pública al menos dice si existe y se puede insertar.
  const o = await fetch(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${id}`, { headers: UA, signal: AbortSignal.timeout(20000) });
  return o.ok;
}

/** Los tráilers que podría tener un título, por orden de preferencia. */
export async function opciones(x) {
  const ids = x.tra ? [x.tra] : [];
  if (x.imdb) {
    const r = await json(`https://v3-cinemeta.strem.io/meta/${x.k === 'p' ? 'movie' : 'series'}/${x.imdb}.json`, {}, 2);
    ids.push(...(r?.meta?.trailers ?? []).map((y) => y.source));
  }
  return [...new Set(ids)].filter((y) => /^[\w-]{11}$/.test(y)).slice(0, 4);
}

/** Guarda {clave: [video o null, día en que se revisó]}. Lo ya revisado se conserva un mes, y lo que no tenía, diez días. */
export async function recolectarTrailers(titulos, minutos = 4) {
  const antes = (await leer('trailers.json', {})).t ?? {};
  const t = {};
  const cola = [];
  for (const x of titulos) {
    if (!x.fondo || x.est === 'proximo') continue;
    const clave = `${x.k}:${x.id}`;
    const a = NO_CORREN.has(antes[clave]?.[0]) ? undefined : antes[clave];
    if (a) t[clave] = a;
    // Sin tráiler de AniList ni número de IMDb no hay dónde buscar.
    if (!x.tra && !x.imdb) continue;
    if (!a || DIA - a[1] > (a[0] ? 30 : 10)) cola.push([clave, x]);
  }
  cola.sort((a, b) => b[1].pop - a[1].pop);
  // Con tope de tiempo, como las series: lo que falte sigue en la próxima pasada.
  const limite = Date.now() + minutos * 60000;
  let revisados = 0;
  const fallos = await enParalelo(cola, 8, async ([clave, x]) => {
    if (Date.now() > limite) return;
    let bueno = null;
    for (const id of await opciones(x)) {
      if (await corre(id)) {
        bueno = id;
        break;
      }
    }
    t[clave] = [bueno, DIA];
    revisados++;
  });
  await guardar('trailers.json', { dia: DIA, t });
  const de = (k) => Object.entries(t).filter(([c, [id]]) => c[0] === k && id).length;
  log(`tráilers: ${de('a')} anime, ${de('d')} dramas, ${de('p')} películas, ${de('s')} series; ${revisados} de ${cola.length} revisados, ${fallos} fallos`);
}
