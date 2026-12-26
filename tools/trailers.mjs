// Un tráiler que de verdad corra dentro de la página para cada título que puede salir en la portada (tiers S y A).
import { DIA, UA, enParalelo, guardar, json, leer, log } from './util.mjs';

// Un poco por debajo del corte de A en src/puntaje.ts: la nota final mezcla varias páginas.
const DESDE = { a: 7.9, d: 8.1, p: 7.9, s: 8.3 };
const CUENTAN = { a: ['al', 'kit', 'mal'], d: ['mdl'], p: ['imdb'], s: ['imdb'] };

/** Si la nota le alcanza para salir en la portada. */
export const alcanza = (x) => CUENTAN[x.k].some((f) => x.src[f]?.[0] >= DESDE[x.k]);

/** Dice si YouTube deja ver un video fuera de su página: los borrados, bloqueados o para mayores de 18 no corren. */
async function corre(id) {
  const r = await fetch(`https://www.youtube.com/embed/${id}?hl=en`, {
    headers: { ...UA, Referer: 'https://kelvinhe04.github.io/' }, signal: AbortSignal.timeout(20000),
  });
  const h = await r.text();
  const estado = /previewPlayabilityStatus\\?":\{\\?"status\\?":\\?"(\w+)/.exec(h)?.[1];
  if (estado === 'OK') return true;
  if (estado === 'ERROR' || estado === 'UNPLAYABLE' || /confirm your age|age-restricted/i.test(h)) return false;
  // A un servidor a veces no le muestra el reproductor. La ficha pública al menos dice si existe y se puede insertar.
  const o = await fetch(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${id}`, { headers: UA, signal: AbortSignal.timeout(20000) });
  return o.ok;
}

/** Guarda {clave: [video o null, día en que se revisó]}. Lo ya revisado se conserva un mes, y lo que no tenía, diez días. */
export async function recolectarTrailers(titulos) {
  const antes = (await leer('trailers.json', {})).t ?? {};
  const t = {};
  const cola = [];
  for (const x of titulos) {
    if (!x.fondo || x.est === 'proximo' || !alcanza(x)) continue;
    const clave = `${x.k}:${x.id}`;
    const a = antes[clave];
    if (a) t[clave] = a;
    if (!a || DIA - a[1] > (a[0] ? 30 : 10)) cola.push([clave, x]);
  }
  cola.sort((a, b) => b[1].pop - a[1].pop);
  // Con tope de tiempo, como las series: lo que falte sigue mañana.
  const limite = Date.now() + 4 * 60000;
  const fallos = await enParalelo(cola, 8, async ([clave, x]) => {
    if (Date.now() > limite) return;
    const ids = x.tra ? [x.tra] : [];
    if (x.imdb) {
      const r = await json(`https://v3-cinemeta.strem.io/meta/${x.k === 'p' ? 'movie' : 'series'}/${x.imdb}.json`, {}, 2);
      ids.push(...(r?.meta?.trailers ?? []).map((y) => y.source));
    }
    let bueno = null;
    for (const id of [...new Set(ids)].filter((y) => /^[\w-]{11}$/.test(y)).slice(0, 4)) {
      if (await corre(id)) {
        bueno = id;
        break;
      }
    }
    t[clave] = [bueno, DIA];
  });
  await guardar('trailers.json', { dia: DIA, t });
  const de = (k) => Object.entries(t).filter(([c, [id]]) => c[0] === k && id).length;
  log(`tráilers: ${de('a')} anime, ${de('d')} dramas, ${de('p')} películas, ${de('s')} series; ${cola.length} revisados, ${fallos} fallos`);
}
