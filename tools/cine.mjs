// Películas, series y dónde ver gratis (de forma legal) los títulos de las cuatro categorías.
//
// - JustWatch: catálogo, títulos en español, imágenes y en qué servicio está cada cosa por país.
// - IMDb: calificación y votos, de su archivo público diario (title.ratings.tsv.gz).
// - TVmaze: si una serie sigue, cuándo sale el próximo episodio y cada cuánto.
// - Wikidata + Internet Archive: películas de dominio público que se pueden ver enteras dentro de la página.
// - datos/youtube.json: listas oficiales de YouTube (ver tools/youtube.mjs).
//
// Todo esto cambia una vez al día, así que las demás pasadas solo miran los episodios nuevos.
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { PARTES } from '../src/comun.js';
import { MINIMO, prepararCatalogo, terminarCatalogo } from './catalogo.mjs';
import { recolectarTrailers } from './trailers.mjs';
import { AHORA, DIA, HORA, UA, enParalelo, espera, guardar, json, leer, limpio, log, tvmaze } from './util.mjs';

export const PAISES = ['PA', 'MX', 'CO', 'AR', 'CL', 'PE', 'EC', 'CR', 'ES', 'US'];
const ANIO = new Date().getUTCFullYear();
const HOY = new Date().toISOString().slice(0, 10);

// ---------------------------------------------------------------- JustWatch

/** Servicios que de verdad dejan ver títulos completos sin pagar. Los demás "gratis" son un episodio de muestra. */
const GRATIS = new Set([
  'Pluto TV', 'Tubi TV', 'Plex', 'VIX', 'Rakuten Viki', 'Rakuten TV', 'rtve', 'Atres Player', 'Filmzie', 'Runtime', 'Nuestro Cine MX', 'Canal Once',
  'Azteca 7', 'The Roku Channel', 'Kanopy', 'Hoopla', 'Fandango at Home Free', 'YouTube Free', 'Xumo Play', 'Fawesome', 'Free Movies Plus', 'Bloodstream',
  'FOUND TV', 'Artiflix', 'CaixaForum+', 'Arte', 'TV5 MONDE', 'iQIYI', 'AsianCrush', 'Retrocrush', 'Midnight Pulp', 'Shout! Factory TV', 'Public Domain Movies',
  'Amazon Prime Video Free with Ads', 'Amasian TV', 'OnDemandKorea', 'Darkroom', 'FlixHouse', 'Filmtap', 'The CW', 'PBS', 'JustWatch TV Free', 'Popcornflix', 'Crackle',
]);
const NOMBRE = { VIX: 'ViX', rtve: 'RTVE Play', 'Tubi TV': 'Tubi', 'Fandango at Home Free': 'Fandango at Home', 'YouTube Free': 'YouTube', 'JustWatch TV Free': 'JustWatch TV', 'Amazon Prime Video Free with Ads': 'Prime Video, sección gratis' };
const GENERO = {
  act: 'Action', ani: 'Animation', cmy: 'Comedy', crm: 'Crime', doc: 'Documentary', drm: 'Drama', fml: 'Family', fnt: 'Fantasy', hrr: 'Horror', hst: 'Historical',
  msc: 'Music', rly: 'Reality', rma: 'Romance', scf: 'Sci-Fi', spt: 'Sports', trl: 'Thriller', war: 'War', wsn: 'Western',
};
const CONSULTA = `query($f:TitleFilter,$n:Int!,$o:Int,$c:Country!){popularTitles(country:$c,filter:$f,first:$n,offset:$o,sortBy:POPULAR){edges{node{
  id objectType ... on Show{totalSeasonCount seasons{totalEpisodeCount content(country:MX,language:"es-419"){seasonNumber}}}
  ... on MovieOrShow{content(country:MX,language:"es-419"){title originalTitle originalReleaseYear originalReleaseDate shortDescription runtime posterUrl
    externalIds{imdbId} genres{shortName} productionCountries scoring{imdbScore imdbVotes tmdbScore tomatoMeter} backdrops{backdropUrl} credits(role:ACTOR,first:5){name}}
  ${PAISES.map((c) => `${c}:offers(country:${c},platform:WEB,filter:{monetizationTypes:[FREE,ADS,FLATRATE]}){monetizationType standardWebURL package{clearName}}`).join(' ')}}}}}}`;

/** JustWatch rechaza consultas muy grandes: con todos estos países caben unos 80 títulos. */
const PAGINA = 80;
/** Desde GitHub frena a quien pide mucho de golpe: todas las consultas pasan por esta fila, una por segundo. */
let turno = 0;
async function enFila() {
  turno = Math.max(turno + 1000, Date.now());
  await espera(turno - Date.now());
}
async function justwatch(filtro, desde = 0, pais = 'US') {
  for (let i = 1; ; i++) {
    await enFila();
    const f = await fetch('https://apis.justwatch.com/graphql', {
      method: 'POST',
      headers: { ...UA, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: CONSULTA, variables: { f: filtro, n: PAGINA, o: desde, c: pais } }),
      signal: AbortSignal.timeout(40000),
    }).catch((e) => ({ status: e.message }));
    const r = f.ok ? await f.json().catch(() => null) : null;
    if (r?.data?.popularTitles) return r.data.popularTitles.edges.map((e) => e.node);
    const que = r?.errors?.[0].message.slice(0, 120) ?? `HTTP ${f.status}`;
    if (i === 5) throw new Error(`JustWatch: ${que}`);
    // Si pide bajar el ritmo, espera toda la fila. Los errores internos suelen salir al segundo intento.
    if (f.status === 429) turno = Math.max(turno, Date.now() + Math.min(60, Number(f.headers.get('retry-after')) || 20) * 1000);
    else await espera(2000 * i);
  }
}

function sinRastreo(u) {
  try {
    const x = new URL(u);
    for (const k of [...x.searchParams.keys()]) if (/^(utm_|source$|catalog$|autoplay$|gclid|tag$|partner)/i.test(k)) x.searchParams.delete(k);
    return /^https?:$/.test(x.protocol) ? x.href : null;
  } catch {
    return null;
  }
}
/** Por país: g = gratis [servicio, enlace], s = servicios con suscripción. */
function ofertas(nodo) {
  const r = {};
  for (const c of PAISES) {
    const g = new Map();
    const s = new Set();
    for (const o of nodo[c] ?? []) {
      const n = o.package.clearName.trim();
      if (o.monetizationType === 'FLATRATE') {
        if (!/channel|with ads|con anuncios/i.test(n)) s.add(n);
      } else if (GRATIS.has(n)) {
        const u = sinRastreo(o.standardWebURL);
        if (u && !g.has(n)) g.set(NOMBRE[n] ?? n, u);
      }
    }
    if (g.size || s.size) r[c] = { ...(g.size ? { g: [...g] } : {}), ...(s.size ? { s: [...s].slice(0, 6) } : {}) };
  }
  return r;
}
const imagen = (u, perfil) => (u ? `https://images.justwatch.com${u.replace('{profile}', perfil).replace('{format}', 'webp')}` : undefined);

function deJustwatch(n, k) {
  const c = n.content;
  const imdb = c.externalIds?.imdbId;
  const s = c.scoring ?? {};
  const temporadas = (n.seasons ?? []).filter((x) => x.content?.seasonNumber > 0);
  const eps = temporadas.reduce((a, x) => a + (x.totalEpisodeCount ?? 0), 0);
  const ini = c.originalReleaseDate ?? (c.originalReleaseYear ? String(c.originalReleaseYear) : null);
  return {
    k,
    id: Number(imdb.slice(2)),
    imdb,
    t: c.title,
    t2: c.originalTitle && c.originalTitle !== c.title ? c.originalTitle : undefined,
    img: imagen(c.posterUrl, 's332'),
    fondo: imagen(c.backdrops?.[0]?.backdropUrl, 's1440'),
    est: ini && ini > HOY ? 'proximo' : 'completo',
    fmt: k === 'p' ? 'Película' : 'Serie',
    eps: k === 'p' ? 1 : eps || null,
    ...(k === 's' ? { nt: temporadas.length || n.totalSeasonCount || undefined } : {}),
    emi: null,
    dur: c.runtime || null,
    prox: null,
    ini,
    fin: k === 'p' ? ini : null,
    // Vienen en orden alfabético: en una coproducción se toma el país más probable.
    org: ['US', 'GB', 'KR'].find((p) => c.productionCountries?.includes(p)) ?? c.productionCountries?.[0],
    gen: (c.genres ?? []).map((g) => GENERO[g.shortName]).filter(Boolean),
    pop: s.imdbVotes ?? 0,
    src: {
      ...(s.imdbScore ? { imdb: [s.imdbScore, s.imdbVotes ?? 0] } : {}),
      ...(s.tmdbScore ? { tmdb: [Math.round(s.tmdbScore * 10) / 10, 0] } : {}),
      ...(s.tomatoMeter ? { rt: [s.tomatoMeter / 10, 0] } : {}),
    },
    ex: { s: c.shortDescription?.trim() || undefined, a: (c.credits ?? []).map((x) => x.name) },
    of: ofertas(n),
  };
}

/** Tramos de años con cuántas páginas pedir en cada uno. */
const tramos = (desde, paginas) => {
  const l = [];
  if (desde < 1940) l.push([desde, 1939, 3]);
  l.push([Math.max(desde, 1940), 1959, 5]);
  for (let a = 1960; a < 1980; a += 5) l.push([a, a + 4, 4]);
  for (let a = 1980; a <= ANIO + 1; a++) l.push([a, a, a >= ANIO - 2 ? paginas + 2 : a >= 1995 ? paginas : 2]);
  return l.flatMap(([min, max, n]) => Array.from({ length: n }, (_, i) => ({ min, max, desde: i * PAGINA })));
};

async function catalogo(k) {
  const mapa = new Map();
  const fallos = await enParalelo(tramos(k === 'p' ? 1915 : 1950, k === 'p' ? 4 : 3), 5, async ({ min, max, desde }) => {
    for (const n of await justwatch({ objectTypes: [k === 'p' ? 'MOVIE' : 'SHOW'], releaseYear: { min, max } }, desde)) {
      const c = n.content;
      if (!/^tt\d+$/.test(c.externalIds?.imdbId ?? '') || !c.posterUrl) continue;
      const paises = c.productionCountries ?? [];
      const dibujos = c.genres?.some((g) => g.shortName === 'ani');
      // El anime y los dramas chinos tienen su propia lista.
      if (dibujos && paises.includes('JP')) continue;
      if (k === 's' && ['CN', 'TW', 'HK'].includes(paises[0])) continue;
      const t = deJustwatch(n, k);
      mapa.set(t.id, t);
    }
  });
  log(`${k === 'p' ? 'películas' : 'series'}: ${mapa.size} en el catálogo, ${fallos} páginas fallidas`);
  return { mapa, fallos };
}

// ---------------------------------------------------------------- IMDb

let imdb;
/** Map de "tt0111161" a [calificación, votos], del archivo que IMDb publica cada día. */
const votosImdb = () =>
  (imdb ??= (async () => {
    const r = await fetch('https://datasets.imdbws.com/title.ratings.tsv.gz', { signal: AbortSignal.timeout(90000) });
    if (!r.ok) throw new Error(`IMDb: HTTP ${r.status}`);
    const m = new Map();
    for (const l of gunzipSync(Buffer.from(await r.arrayBuffer())).toString('utf8').split('\n')) {
      const [id, n, v] = l.split('\t');
      if (Number(v) >= 100) m.set(id, [Number(n), Number(v)]);
    }
    log(`IMDb: ${m.size} calificaciones`);
    return m;
  })());

// ---------------------------------------------------------------- dominio público

/**
 * Películas sin derechos de autor en Estados Unidos que están en Internet Archive. Después de 1930 solo cuentan las
 * estadounidenses: a las de otros países la ley les devolvió los derechos en 1996.
 */
async function dominioPublico() {
  const q = `SELECT ?f ?fLabel ?imdb ?ia ?n WHERE{?f wdt:P31 wd:Q11424; wdt:P345 ?imdb; wdt:P724 ?ia; p:P6216 ?st; wikibase:sitelinks ?n; wdt:P577 ?d.
    ?st ps:P6216 wd:Q19652. OPTIONAL{?st pq:P1001 ?j} FILTER(YEAR(?d)<=${ANIO - 96} || (?j=wd:Q30 && EXISTS{?f wdt:P495 wd:Q30})) FILTER(?n>8)
    SERVICE wikibase:label{bd:serviceParam wikibase:language "es,en".}}`;
  const r = await json(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(q)}`, { limite: 55000 }, 2);
  const porFilm = new Map();
  for (const b of r.results.bindings) {
    const x = porFilm.get(b.imdb.value) ?? { imdb: b.imdb.value, t: b.fLabel.value, ids: new Set() };
    x.ids.add(b.ia.value);
    porFilm.set(b.imdb.value, x);
  }
  // Las copias van de la más vista a la menos; las que ya no existen no aparecen.
  const ids = [...porFilm.values()].flatMap((x) => [...x.ids]).filter((i) => /^[\w.-]+$/.test(i));
  const vistas = new Map();
  const fallos = await enParalelo(Array.from({ length: Math.ceil(ids.length / 40) }, (_, i) => ids.slice(i * 40, i * 40 + 40)), 3, async (l) => {
    const b = await json(
      `https://archive.org/advancedsearch.php?q=${encodeURIComponent(`mediatype:movies AND identifier:(${l.map((i) => `"${i}"`).join(' OR ')})`)}&fl[]=identifier&fl[]=downloads&rows=100&output=json`,
    );
    for (const d of b.response.docs) vistas.set(d.identifier, d.downloads ?? 0);
  });
  const l = [];
  for (const x of porFilm.values()) {
    const ids = [...x.ids].filter((i) => vistas.has(i)).sort((a, b) => vistas.get(b) - vistas.get(a));
    if (ids.length) l.push({ imdb: x.imdb, t: x.t, ids });
  }
  log(`dominio público: ${l.length} películas en Internet Archive, ${fallos} fallos`);
  return { l, completo: !fallos };
}

// Copias que se comprobó que no arrancan en un navegador (node pruebas/peliculas-archive.mjs).
const NO_ABREN = new Set(JSON.parse(await readFile(new URL('../datos/archive-no-abren.json', import.meta.url), 'utf8')));
const segundos = (s) => (/^[\d:.]+$/.test(s ?? '') ? String(s).split(':').reduce((a, x) => a * 60 + Number(x), 0) : 0);

/**
 * La copia con la película entera que mejor se ve: hay fichas que solo guardan fragmentos o el tráiler. "h.264 MPEG4"
 * se descarta porque los navegadores sacan el sonido pero no la imagen.
 */
async function copiaEntera(ids, minutos) {
  // Las mudas se proyectaban a distintas velocidades, por eso el margen es amplio.
  const minimo = minutos ? minutos * 60 * 0.6 : 2400;
  let reserva;
  for (const id of ids.slice(0, 5)) {
    if (NO_ABREN.has(id)) continue;
    const r = await json(`https://archive.org/metadata/${id}/files`);
    const videos = (r?.result ?? [])
      .filter((f) => /\.(mp4|m4v)$/i.test(f.name) && /^(h\.264( IA| HD)?|MPEG4|512Kb MPEG4)$/.test(f.format) && segundos(f.length) >= minimo)
      .map((f) => ({ v: f.name, alto: Number(f.height) || 0, ritmo: Number(f.size) / segundos(f.length), directo: /^h\.264/.test(f.format) }))
      // Primero lo que ya viene listo para la web, y de eso lo más nítido que el servidor entrega sin pausas: unos 2 megabits por segundo.
      .sort((x, y) => Number(y.ritmo < 260000) - Number(x.ritmo < 260000) || Number(y.directo) - Number(x.directo) || y.alto - x.alto || x.ritmo - y.ritmo);
    const mejor = videos[0];
    if (!mejor) continue;
    if (mejor.alto >= 360 && mejor.ritmo < 400000) return { ia: id, v: mejor.v };
    reserva ??= { ia: id, v: mejor.v };
  }
  return reserva;
}

/** Un clásico que JustWatch no trae entre lo más popular: su ficha sale de Cinemeta. */
async function deCinemeta(x) {
  const m = (await json(`https://v3-cinemeta.strem.io/meta/movie/${x.imdb}.json`))?.meta;
  if (!m?.name || !m.poster) return null;
  const anio = /\d{4}/.exec(m.year ?? m.releaseInfo ?? '')?.[0] ?? null;
  const GEN = { History: 'Historical', Animation: 'Animation', 'Science Fiction': 'Sci-Fi' };
  return {
    k: 'p', id: Number(x.imdb.slice(2)), imdb: x.imdb, t: x.t.startsWith('Q') ? m.name : x.t, t2: m.name !== x.t ? m.name : undefined,
    img: m.poster.replace('/small/', '/medium/'), fondo: m.background, est: 'completo', fmt: 'Película', eps: 1, emi: null, dur: Number.parseInt(m.runtime, 10) || null,
    prox: null, ini: anio, fin: anio, org: undefined, gen: (m.genres ?? []).map((g) => GEN[g] ?? g), pop: 0, src: {}, ex: { s: m.description, a: m.cast?.slice(0, 5) ?? [] }, of: {},
  };
}

// ---------------------------------------------------------------- series: qué sigue

const DIAS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

async function mirarTvmaze(t) {
  let m = await tvmaze(t.tvm ? `shows/${t.tvm}?embed=nextepisode` : `lookup/shows?imdb=${t.imdb}`);
  t.revTv = AHORA;
  if (!m) return void (t.tvm = 0);
  t.tvm = m.id;
  t.net = (m.network ?? m.webChannel)?.name;
  if (m.rating?.average) t.src.tvm = [m.rating.average, 0];
  t.sigue = m.status !== 'Ended';
  t.fin = m.ended ?? null;
  if (!m._embedded && m._links?.nextepisode) m = (await tvmaze(`shows/${m.id}?embed=nextepisode`)) ?? m;
  const p = m._embedded?.nextepisode;
  const antes = t.prox?.at;
  t.prox = p?.airstamp ? { ep: p.number ?? 1, temp: p.season, at: Date.parse(p.airstamp) / 1000 } : null;
  t.cad = m.schedule?.days?.length ? { eps: m.schedule.days.length, dias: m.schedule.days.map((d) => DIAS.indexOf(d)).sort() } : undefined;
  if (t.prox && t.prox.at !== antes) {
    // Cuántos episodios han salido y cuántos hay anunciados, contando todas las temporadas.
    const l = (await tvmaze(`shows/${m.id}/episodes`)) ?? [];
    t.emi = l.filter((e) => e.airstamp && Date.parse(e.airstamp) / 1000 <= AHORA).length;
    t.eps = Math.max(l.length, t.emi);
    t.nt = Math.max(1, ...l.map((e) => e.season));
    const juntos = l.filter((e) => e.airstamp === p.airstamp);
    if (juntos.length > 1) t.prox.hasta = juntos.at(-1).number;
  }
}
function estadoSerie(t) {
  const lanzada = t.ini && t.ini <= HOY;
  if (t.prox && t.prox.at < AHORA - HORA) t.prox = null;
  if (!lanzada) t.est = 'proximo';
  else if (t.prox && t.prox.at < AHORA + 45 * 86400) t.est = 'emision';
  else t.est = t.sigue ? 'pausa' : 'completo';
  if (t.est === 'completo' || !t.prox) t.emi = lanzada ? t.eps : 0;
  if (t.est !== 'emision') delete t.cad;
}

// ---------------------------------------------------------------- dónde ver el anime y los dramas

/** Empareja títulos ya recolectados con JustWatch por nombre y año, y devuelve sus ofertas. */
async function ofertasDe(k, titulos, filtro, paginas) {
  const base = (s) => limpio((s ?? '').replace(/\((19|20)\d\d\)/g, ''));
  const indice = new Map();
  for (const t of titulos) for (const n of [t.t, t.t2, t.t3]) if (n && base(n)) indice.set(base(n), [...(indice.get(base(n)) ?? []), t]);
  const r = new Map();
  await enParalelo(Array.from({ length: paginas }, (_, i) => i * PAGINA), 4, async (desde) => {
    for (const n of await justwatch(filtro, desde, k === 'a' ? 'MX' : 'US')) {
      const c = n.content;
      const candidatos = [c.title, c.originalTitle].flatMap((x) => indice.get(base(x)) ?? []);
      const t = candidatos
        .filter((x) => Math.abs(Number(x.ini?.slice(0, 4)) - c.originalReleaseYear) <= 1)
        .sort((a, b) => b.pop - a.pop)[0];
      if (!t || r.has(t.id)) continue;
      r.set(t.id, ofertas(n));
      t.fondo ??= imagen(c.backdrops?.[0]?.backdropUrl, 's1440');
      t.imdb ??= c.externalIds?.imdbId;
    }
  });
  return r;
}

// ---------------------------------------------------------------- todo junto

const CUANTAS = { p: { fijas: 2000, reciente: 2500, espera: 250, nueva: 200 }, s: { fijas: 850, reciente: 1500, espera: 120, nueva: 80 } };
/** Lo recién estrenado entra aunque casi nadie haya votado, para que no desaparezca entre el estreno y sus primeros votos. */
const RECIEN = new Date((AHORA - 120 * 86400) * 1000).toISOString().slice(0, 10);

/** Lo más votado de siempre, lo reciente que ya tiene opiniones y lo más esperado. */
function elegir(mapa, k, votos) {
  const q = CUANTAS[k];
  const l = [...mapa.values()];
  for (const t of l) {
    const v = votos?.get(t.imdb);
    if (v) t.src.imdb = v;
    t.pop = t.src.imdb?.[1] ?? 0;
  }
  const porVotos = l.filter((t) => t.est !== 'proximo').sort((a, b) => b.pop - a.pop);
  const reciente = `${ANIO - 1}-01-01`;
  return [
    ...new Set([
      ...porVotos.slice(0, q.fijas),
      ...porVotos.filter((t) => t.ini >= reciente && t.pop >= q.reciente),
      ...porVotos.filter((t) => t.ini >= RECIEN).slice(0, q.nueva),
      ...l.filter((t) => t.est === 'proximo').slice(0, q.espera),
    ]),
  ];
}

// Se sube cuando cambia qué se recolecta, para que el bloque diario corra de una vez y no al día siguiente.
const RECETA = 4;

export async function recolectarCine() {
  const [pp, ps, anime, animeMas, drama, dramaMas] = await Promise.all(['peliculas', 'series', 'anime', 'anime-mas', 'drama', 'drama-mas'].map((n) => leer(`${n}.json`, { titulos: [] })));
  anime.titulos.push(...animeMas.titulos);
  drama.titulos.push(...dramaMas.titulos);
  let peliculas = pp.titulos;
  let series = ps.titulos;

  if (pp.dia !== DIA || ps.dia !== DIA || pp.receta !== RECETA) {
    const resto = prepararCatalogo(votosImdb());
    const [cp, cs, votos, { l: libres, completo }] = await Promise.all([
      catalogo('p'),
      catalogo('s'),
      votosImdb().catch((e) => log('  fallo:', e.message)),
      dominioPublico().catch((e) => (log('  fallo:', e.message), { l: [], completo: false })),
    ]);
    // Sin catálogo se conserva lo del día anterior y se vuelve a intentar en la próxima pasada.
    if (cp.mapa.size < 500 || cs.mapa.size < 300) throw new Error('JustWatch no respondió');
    peliculas = elegir(cp.mapa, 'p', votos);
    const puestas = new Set(peliculas.map((t) => t.imdb));
    await enParalelo(libres.filter((x) => !puestas.has(x.imdb)), 6, async (x) => {
      const t = cp.mapa.get(Number(x.imdb.slice(2))) ?? (await deCinemeta(x));
      if (!t) return;
      const v = votos?.get(t.imdb);
      if (!v || v[1] < 800) return;
      t.src.imdb = v;
      t.pop = v[1];
      peliculas.push(t);
    });
    for (const t of peliculas) if (t.est === 'proximo' && t.ini?.length === 10) t.prox = { ep: 1, at: Date.parse(`${t.ini}T17:00:00Z`) / 1000, aprox: 1 };

    const antes = new Map(ps.titulos.map((t) => [t.id, t]));
    series = elegir(cs.mapa, 's', votos).map((t) => {
      const a = antes.get(t.id);
      if (a) for (const c of ['tvm', 'net', 'sigue', 'fin', 'prox', 'cad', 'revTv', 'emi']) if (a[c] !== undefined) t[c] = a[c];
      if (a?.prox) t.eps = a.eps;
      if (a?.src.tvm) t.src.tvm = a.src.tvm;
      return t;
    });

    const [ofA, ofD] = await Promise.all([
      ofertasDe('a', anime.titulos, { productionCountries: ['JP'], genres: ['ani'] }, 20),
      ofertasDe('d', drama.titulos, { productionCountries: ['CN', 'TW', 'HK'], objectTypes: ['SHOW'] }, 15),
    ]);
    log(`dónde ver: ${ofA.size} anime y ${ofD.size} dramas encontrados en JustWatch`);
    // Lo que JustWatch ya dijo también sirve para los títulos del catálogo largo.
    const conVotos = [cp, cs].flatMap((c) => [...c.mapa.values()]).filter((t) => (votos?.get(t.imdb)?.[1] ?? 0) >= MINIMO[t.k]);
    const todas = [
      ...new Map([...conVotos, ...peliculas, ...series].map((t) => [`${t.k}:${t.id}`, t.of])),
      ...[...ofA].map(([id, o]) => [`a:${id}`, o]),
      ...[...ofD].map(([id, o]) => [`d:${id}`, o]),
    ];
    for (const c of PAISES) await guardar(`ver-${c}.json`, Object.fromEntries(todas.filter(([, o]) => o[c]).map(([k, o]) => [k, o[c]])));
    // Las imágenes anchas de los dramas y del anime sin banner se guardan aparte: su recolección las reescribe.
    const extra = {};
    for (const t of [...anime.titulos, ...drama.titulos]) if (t.fondo?.includes('justwatch')) extra[`${t.k}:${t.id}`] = t.fondo;
    await guardar('fondos.json', extra);

    const youtube = JSON.parse(await readFile(new URL('../datos/youtube.json', import.meta.url), 'utf8'));
    const aqui = Object.fromEntries(Object.entries(youtube).map(([k, l]) => [k, l.map(({ t, ...x }) => x)]));
    const ya = await leer('aqui.json', {});
    const porImdb = new Map(peliculas.map((t) => [t.imdb, t]));
    const conFicha = libres.filter((x) => porImdb.has(x.imdb));
    await enParalelo(conFicha, 6, async (x) => {
      const clave = `p:${Number(x.imdb.slice(2))}`;
      const antes = ya[clave]?.[0];
      const copia = antes?.v && x.ids.includes(antes.ia) && !NO_ABREN.has(antes.ia) ? antes : await copiaEntera(x.ids, porImdb.get(x.imdb).dur);
      if (copia) aqui[clave] = [copia];
    });
    // Si Internet Archive no respondió, sigue valiendo lo que ya se había encontrado.
    if (!completo) for (const [clave, x] of Object.entries(ya)) if (x[0]?.ia && !NO_ABREN.has(x[0].ia)) aqui[clave] ??= x;
    log(`dominio público: ${conFicha.filter((x) => aqui[`p:${Number(x.imdb.slice(2))}`]).length} de ${conFicha.length} con la película entera`);
    await guardar('aqui.json', aqui);

    await terminarCatalogo(resto, {
      puestos: { p: new Set(peliculas.map((t) => t.id)), s: new Set(series.map((t) => t.id)) },
      justwatch: { p: cp.mapa, s: cs.mapa },
      aparte: [...anime.titulos, ...drama.titulos],
    }).catch((e) => log('  fallo:', e.message));

    // Sinopsis y reparto van repartidos en partes: al abrir una ficha se baja solo la suya.
    for (const l of [peliculas, series]) {
      const partes = Array.from({ length: PARTES }, () => ({}));
      for (const t of l) {
        partes[t.id % PARTES][t.id] = t.ex;
        delete t.ex;
        delete t.of;
      }
      for (const [i, x] of partes.entries()) await guardar(`detalle-${l[0].k}-${i}.json`, x);
    }
    pp.dia = ps.dia = DIA;
    pp.receta = RECETA;
  }
  await guardar('peliculas.json', { gen: AHORA, dia: pp.dia, receta: pp.receta, titulos: peliculas });
  for (const t of series) estadoSerie(t);
  await guardar('series.json', { gen: AHORA, dia: ps.dia, titulos: series });

  // Los tráilers van a la vez que las series, que se leen de otra página. El anime sin imagen ancha y los dramas la tienen aparte.
  const anchas = await leer('fondos.json', {});
  for (const t of [...anime.titulos, ...drama.titulos]) t.fondo ??= anchas[`${t.k}:${t.id}`];
  const trailers = recolectarTrailers([...anime.titulos, ...drama.titulos, ...peliculas, ...series]).catch((e) => log('  fallo:', e.message));

  // Series: primero las nuevas, luego las que tienen episodio cerca y de a poco el resto.
  const edad = (t) => AHORA - (t.revTv ?? 0);
  const cola = [
    ...series.filter((t) => !t.revTv),
    ...series.filter((t) => t.revTv && t.tvm && ((t.est === 'emision' && edad(t) > 6 * HORA) || (t.prox && t.prox.at < AHORA))),
    ...series.filter((t) => t.revTv && t.tvm && t.est !== 'emision' && edad(t) > (t.sigue ? 2 : 20) * 86400).slice(0, 60),
  ].slice(0, 900);
  // Con tope de tiempo: lo que falte sigue en la próxima pasada, y mientras tanto la página ya se publica.
  const limite = Date.now() + 5 * 60000;
  let hechas = 0;
  const fallos = await enParalelo(cola, 4, async (t) => {
    if (Date.now() > limite) return;
    await mirarTvmaze(t);
    hechas++;
  });
  for (const t of series) estadoSerie(t);
  log(`series: ${hechas} de ${cola.length} revisadas en TVmaze, ${fallos} fallos, ${series.filter((t) => t.est === 'emision').length} en emisión`);
  await guardar('series.json', { gen: AHORA, dia: ps.dia, titulos: series });
  await trailers;
  return { peliculas, series };
}
