// El catálogo entero de películas y series: todo título de IMDb con los votos que hacen falta para tener nota.
//
// - IMDb: títulos, años, géneros, duración, episodios y votos, de los archivos que publica cada día.
// - Wikidata: países y título en español.
// - TVmaze: si una serie sigue y cuándo sale el próximo episodio.
//
// Lo más votado va aparte, con imágenes y dónde verlo (tools/cine.mjs). Esto es lo demás, en filas cortas.
import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { aFila } from '../src/comun.js';
import { AHORA, DIA, UA, enParalelo, guardar, json, leer, limpio, log, tvmaze } from './util.mjs';

/** Los mismos mínimos de src/puntaje.ts. */
export const MINIMO = { p: 800, s: 500 };
const TIPOS = { movie: 'p', tvMovie: 'p', video: 'p', tvSpecial: 'p', tvSeries: 's', tvMiniSeries: 's' };
const GENERO = { History: 'Historical', Sport: 'Sports', 'Reality-TV': 'Reality', Musical: 'Music' };
/** Lo chino que no es una ficción con actores no sale en la lista de dramas. */
const FUERA_DE_DRAMA = new Set(['Animation', 'Documentary', 'Reality', 'Talk-Show', 'Game-Show', 'News']);
const POR_PARTE = 12000;
const ANIO = new Date().getUTCFullYear();

/** Líneas de un archivo de IMDb, por montones: descomprimido pasa de un giga y no cabe entero. */
async function* lineas(nombre) {
  const r = await fetch(`https://datasets.imdbws.com/${nombre}.tsv.gz`, { headers: UA, signal: AbortSignal.timeout(300000) });
  if (!r.ok) throw new Error(`IMDb ${nombre}: HTTP ${r.status}`);
  const texto = new TextDecoder();
  let resto = '';
  for await (const b of Readable.fromWeb(r.body).pipe(createGunzip({ chunkSize: 1 << 20 }))) {
    const l = (resto + texto.decode(b, { stream: true })).split('\n');
    resto = l.pop();
    yield l;
  }
  if (resto) yield [resto];
}
const dato = (s) => (s === '\\N' || s === undefined ? undefined : s);

async function deImdb(votos) {
  const m = new Map();
  for await (const l of lineas('title.basics'))
    for (const x of l) {
      const v = votos.get(x.slice(0, x.indexOf('\t')));
      if (!v || v[1] < MINIMO.s) continue;
      const [imdb, tipo, t, original, adulto, ini, fin, dur, gen] = x.split('\t');
      const k = TIPOS[tipo];
      const generos = (dato(gen) ?? '').split(',').filter(Boolean);
      if (!k || v[1] < MINIMO[k] || adulto !== '0' || generos.includes('Adult') || !dato(ini)) continue;
      // Entre los especiales y lo que salió directo en video hay muchas piezas cortas.
      if ((tipo === 'video' || tipo === 'tvSpecial') && !(Number(dur) >= 40)) continue;
      m.set(imdb, {
        k, id: Number(imdb.slice(2)), t, original: original !== t ? original : undefined, ini, fin: dato(fin), dur: Number(dato(dur)) || undefined,
        gen: [...new Set(generos.map((g) => GENERO[g] ?? g))], mini: tipo === 'tvMiniSeries', src: { imdb: v },
      });
    }
  for await (const l of lineas('title.episode'))
    for (const x of l) {
      const [, serie, temporada] = x.split('\t');
      const t = m.get(serie);
      if (!t) continue;
      t.eps = (t.eps ?? 0) + 1;
      if (Number(temporada) > (t.nt ?? 0)) t.nt = Number(temporada);
    }
  log(`IMDb: ${m.size} películas y series con votos suficientes`);
  return m;
}

/** Todas las series de TVmaze con número de IMDb, y los episodios que vienen. */
async function deTvmaze() {
  const series = new Map();
  let fin = Infinity;
  const paginas = Array.from({ length: 700 }, (_, i) => i);
  const fallos = await enParalelo(paginas, 6, async (p) => {
    if (p >= fin) return;
    const l = await tvmaze(`shows?page=${p}`);
    if (!l) return void (fin = Math.min(fin, p));
    for (const s of l) if (s.externals?.imdb) series.set(s.externals.imdb, { id: s.id, sigue: s.status !== 'Ended', net: s.network ?? s.webChannel });
  });
  const vienen = new Map();
  for (const e of (await tvmaze('schedule/full', { limite: 90000 }).catch(() => null)) ?? []) {
    const at = Date.parse(e.airstamp) / 1000;
    if (!(at > AHORA) || !e.number) continue;
    const id = e._embedded?.show?.id;
    const p = vienen.get(id);
    if (!p || at < p.at) vienen.set(id, { ep: e.number, temp: e.season, at });
    else if (at === p.at) p.hasta = Math.max(p.hasta ?? p.ep, e.number);
  }
  log(`TVmaze: ${series.size} series, ${vienen.size} con episodios por venir, ${fallos} fallos`);
  return { series, vienen };
}

/** País y título en español de cada uno. Se guarda: solo se pregunta por los nuevos y, de vez en cuando, por los que no tenían país. */
async function deWikidata(ids) {
  const f = await leer('wikidata.json', { t: {} });
  const faltan = ids.filter((id) => !f.t[id] || (!f.t[id][0] && id % 10 === DIA % 10));
  const limite = Date.now() + 6 * 60000;
  const fallos = await enParalelo(Array.from({ length: Math.ceil(faltan.length / 300) }, (_, i) => faltan.slice(i * 300, i * 300 + 300)), 2, async (l) => {
    if (Date.now() > limite) return;
    const query = `SELECT ?i (GROUP_CONCAT(DISTINCT ?p;separator=",") AS ?pais) (SAMPLE(?n) AS ?es) WHERE{VALUES ?i{${l.map((id) => `"tt${String(id).padStart(7, '0')}"`).join(' ')}}
      ?f wdt:P345 ?i. OPTIONAL{?f wdt:P495/wdt:P297 ?p} OPTIONAL{?f rdfs:label ?n FILTER(LANG(?n)="es")}} GROUP BY ?i`;
    const r = await json('https://query.wikidata.org/sparql?format=json', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `query=${encodeURIComponent(query)}`,
    });
    for (const id of l) f.t[id] = ['', ''];
    for (const b of r.results.bindings)
      f.t[Number(b.i.value.slice(2))] = [b.pais?.value ?? '', (b.es?.value ?? '').replace(/\s*\((película|serie|telefilme|telefilm|miniserie|documental|programa|telenovela|film)\b[^)]*\)$/i, '')];
  });
  await guardar('wikidata.json', f);
  log(`Wikidata: ${faltan.length} consultados, ${fallos} fallos`);
  return f.t;
}

/** Lo que tarda se empieza antes, mientras JustWatch responde a su ritmo. */
export function prepararCatalogo(votos) {
  const r = { imdb: votos.then(deImdb), tv: deTvmaze() };
  // Si algo falla se sabrá al terminar; mientras tanto no debe tumbar lo demás.
  for (const p of Object.values(r)) p.catch(() => {});
  return r;
}

/** `puestos` son los de la lista principal; `justwatch`, lo que se sabe de cada título por esa vía; `aparte`, el anime y los dramas, que tienen su propia lista. */
export async function terminarCatalogo(previo, { puestos, justwatch, aparte }) {
  const [imdb, tv] = await Promise.all([previo.imdb, previo.tv]);
  const wiki = await deWikidata([...imdb.values()].map((t) => t.id));
  const nombres = new Map();
  for (const t of aparte) for (const n of [t.t, t.t2]) if (limpio(n)) nombres.set(limpio(n), [...(nombres.get(limpio(n)) ?? []), Number(t.ini?.slice(0, 4))]);
  const enOtraLista = (t) => [t.t, t.original].some((n) => nombres.get(limpio(n))?.some((a) => Math.abs(a - Number(t.ini)) <= 1));

  const r = { p: [], s: [] };
  for (const [clave, t] of imdb) {
    if (puestos[t.k].has(t.id)) continue;
    const [paises, es] = wiki[t.id] ?? ['', ''];
    const p = paises ? paises.split(',') : [];
    const jw = justwatch[t.k].get(t.id);
    const s = tv.series.get(clave);
    // El anime y los dramas chinos ya están en lo suyo. Sin país claro, se reconocen por el nombre y el año.
    const chino = p.length > 0 && p.every((x) => ['CN', 'TW', 'HK'].includes(x));
    // Lo que JustWatch sí trajo no es anime: ahí se aparta por su propia clasificación, y a IMDb se le cuela alguna de Godzilla.
    if (!jw && t.gen.includes('Animation') && (paises === 'JP' || ((!p.length || p.includes('JP') || chino) && enOtraLista(t)))) continue;
    if (t.k === 's' && !t.gen.some((g) => FUERA_DE_DRAMA.has(g)) && (chino || (!p.length && enOtraLista(t)))) continue;
    const titulo = jw?.t ?? (es || t.t);
    const otro = [t.t, t.original].find((n) => n && limpio(n) !== limpio(titulo));
    const x = { ...t, t: titulo, t2: otro, img: jw?.img, org: jw?.org ?? ['US', 'GB', 'KR'].find((c) => p.includes(c)) ?? p[0] ?? s?.net?.country?.code };
    if (t.k === 's') {
      x.prox = s && tv.vienen.get(s.id);
      x.net = s?.net?.name;
      if (x.prox && x.prox.at < AHORA + 45 * 86400) x.est = 'emision';
      else if (s ? s.sigue : !t.mini && !t.fin && Number(t.ini) > ANIO - 3) x.est = 'pausa';
      else x.est = 'completo';
    }
    r[t.k].push(x);
  }
  for (const [k, nombre] of [['p', 'peliculas'], ['s', 'series']]) {
    const l = r[k].sort((a, b) => b.src.imdb[1] - a.src.imdb[1]);
    const generos = [...new Set(l.flatMap((t) => t.gen))];
    const partes = Math.max(1, Math.ceil(l.length / POR_PARTE));
    for (let i = 0; i < partes; i++)
      await guardar(`${nombre}-mas-${i}.json`, { gen: AHORA, partes, generos, filas: l.slice(i * POR_PARTE, (i + 1) * POR_PARTE).map((t) => aFila(t, generos)) });
  }
  log(`catálogo completo: ${r.p.length} películas y ${r.s.length} series más`);
  return r;
}
