// Busca listas oficiales de YouTube con episodios completos y anota en qué países se pueden ver.
// Se corre a mano de vez en cuando; el resultado se guarda en datos/youtube.json y se revisa antes de subirlo.
//
//   node tools/youtube.mjs
import { readFile, writeFile } from 'node:fs/promises';

const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143 Safari/537.36', 'Accept-Language': 'en' };
// Solo canales de los dueños de los derechos o de sus distribuidores.
const DRAMAS = { iQIYISpanish: 'es', WeTVSpanish: 'es', mgtvspanish: 'es', iQIYIofficial: 'en', WeTVEnglish: 'en', YoukuEnglish: 'en', YoYoEnglishChannel: 'en' };
const CANALES_ANIME = { TMSAnimeLatino: 'es', GundamInfo: 'en', RetroCrush: 'en' };
const DOBLADO = /\bdub|doblad|doblaje|latino/i;
const ANIME = /^(Muse |Ani-One|vizmedia|VIZ|Crunchyroll|TMS|GundamInfo|TOEI|Toei|ADN|Netflix|It's Anime|REMOW|KADOKAWA|TOHO|Aniplex|Tubi|RetroCrush|AsianCrush|Pokémon|The Official Pokémon|Bilibili|Tencent|YOUKU|iQIYI|Yu-Gi-Oh|NARUTO|BLEACH|Shin ?chan|Anime Log|アニメログ|Discotek|Adult Swim|Sentai|HIDIVE|Medialink|Mighty Media|ANIPLUS|Lionsgate|Warner)/i;
const RELLENO = /trailer|tráiler|preview|avance|highlight|clip|bts|ost\b|detrás de cámaras|behind the scene|花絮|预告|shorts|member|kiwi only|marat[oó]n|SEEDGP|lgbt \| *$/i;

const texto = (u) => fetch(u, { headers: UA, signal: AbortSignal.timeout(20000) }).then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))));
async function enParalelo(l, n, f) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < l.length) {
      const x = l[i++];
      await f(x).catch(() => {});
    }
  }));
}
const limpio = (s) => (s ?? '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '');
const datos = async (n) => JSON.parse(await readFile(new URL(`../public/data/${n}.json`, import.meta.url), 'utf8')).titulos;
const candidatas = [];

// ------------------------------------------------ anime: las que AniList enlaza
const anime = await datos('anime');
const lotes = Array.from({ length: Math.ceil(anime.length / 50) }, (_, i) => anime.slice(i * 50, i * 50 + 50).map((t) => t.id));
await enParalelo(lotes, 4, async (ids) => {
  const r = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: 'query($i:[Int]){Page(perPage:50){media(id_in:$i){id externalLinks{url type isDisabled}}}}', variables: { i: ids } }),
  });
  for (const m of (await r.json()).data.Page.media)
    for (const l of m.externalLinks) {
      const lista = /[?&]list=(PL[\w-]+)/.exec(l.url)?.[1];
      if (l.type === 'STREAMING' && !l.isDisabled && lista) candidatas.push({ clave: `a:${m.id}`, l: lista });
    }
});
console.log('anime:', candidatas.length, 'listas');

// ------------------------------------------------ listas de los canales oficiales
const dramas = await datos('drama');
const listas = new Map();
const todos = { ...DRAMAS, ...CANALES_ANIME };
await enParalelo(Object.keys(todos).flatMap((c) => ['', '?view=1&sort=dd', '?view=1&sort=lad', '?view=1&sort=da'].map((o) => [c, o])), 6, async ([c, o]) => {
  const j = JSON.parse(/var ytInitialData = (\{.*?\});<\/script>/s.exec(await texto(`https://www.youtube.com/@${c}/playlists${o}`))[1]);
  const andar = (x) => {
    if (!x || typeof x !== 'object') return;
    const v = x.lockupViewModel;
    if (v && /^PL/.test(v.contentId)) listas.set(v.contentId, { c, t: v.metadata?.lockupMetadataViewModel?.title?.content ?? '' });
    for (const k in x) andar(x[k]);
  };
  andar(j);
});
for (const [l, { c, t }] of listas) {
  if (RELLENO.test(t)) continue;
  const partes = t.split(/[|｜【】[\]·💕✨▶️⏯️]+/u).map(limpio).filter((p) => p.length > 3 || /\p{Script=Han}{2,}/u.test(p));
  const todo = limpio(t);
  const esDrama = c in DRAMAS;
  const d = (esDrama ? dramas : anime)
    .filter((x) => {
      const otro = limpio(x.t2);
      return (/\p{Script=Han}{3,}/u.test(otro) && todo.includes(otro)) || partes.includes(limpio(x.t)) || (!esDrama && partes.includes(otro));
    })
    .sort((a, b) => b.pop - a.pop)[0];
  if (d) candidatas.push({ clave: `${esDrama ? 'd' : 'a'}:${d.id}`, l, i: todos[c], dob: DOBLADO.test(t) });
}
console.log('de los canales:', listas.size, 'listas;', candidatas.length, 'candidatas en total');

// ------------------------------------------------ canal, episodios completos y países
const salida = {};
const fuera = { bloqueados: 0, canal: 0, cortos: 0, sinPais: 0 };
const duracion = new Map([...anime.map((t) => [`a:${t.id}`, t.dur]), ...dramas.map((t) => [`d:${t.id}`, t.dur])]);
const segundos = (s) => s.split(':').reduce((a, x) => a * 60 + Number(x), 0);
await enParalelo(candidatas, 12, async (x) => {
  const o = JSON.parse(await texto(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/playlist?list=${x.l}`)}`));
  if (x.clave[0] === 'a' && !x.i && !ANIME.test(o.author_name)) return void fuera.canal++;
  const pagina = await texto(`https://www.youtube.com/playlist?list=${x.l}`);
  const largos = [...pagina.matchAll(/"text":"(\d+:\d\d(?::\d\d)?)"/g)].map((m) => segundos(m[1]));
  // Los canales mezclan episodios con avances y pedazos: solo vale una lista donde la mayoría dura como un episodio.
  const minimo = (duracion.get(x.clave) || (x.clave[0] === 'a' ? 23 : 42)) * 60 * 0.6;
  const n = largos.filter((s) => s >= minimo).length;
  if (largos.length && (n < 2 || n < largos.length * 0.6)) return void fuera.cortos++;
  const ids = [...new Set([...pagina.matchAll(/"videoId":"([\w-]{11})"/g)].map((m) => m[1]))];
  const v = ids[0] ?? /\/vi\/([\w-]{11})/.exec(o.thumbnail_url)?.[1];
  const h = await texto(`https://www.youtube.com/watch?v=${v}`);
  // Un video para mayores de 18, o con la inserción apagada, no corre fuera de YouTube.
  const otro = ids[1] ? await texto(`https://www.youtube.com/watch?v=${ids[1]}`) : '';
  if ([h, otro].some((x) => /og:restrictions:age|"playableInEmbed":false/.test(x))) return void fuera.bloqueados++;
  const p = /regionsAllowed" content="([^"]*)"/.exec(h)?.[1] ?? /"availableCountries":\[([^\]]*)\]/.exec(h)?.[1]?.replaceAll('"', '');
  if (!p) return void fuera.sinPais++;
  const paises = p.split(',');
  if (salida[x.clave]?.some((y) => y.l === x.l)) return;
  (salida[x.clave] ??= []).push({
    l: x.l, c: o.author_name.replace(/ ?- ?Get.*$/i, '').trim(), n: n || undefined, p: paises.length > 200 ? '*' : paises.sort().join(' '), i: x.i,
    d: x.dob || DOBLADO.test(o.title) ? 1 : undefined, t: o.title.slice(0, 120),
  });
});
const orden = Object.fromEntries(Object.entries(salida).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true })));
await writeFile(new URL('../datos/youtube.json', import.meta.url), `${JSON.stringify(orden, null, 1)}\n`);
const todas = Object.values(salida).flat();
console.log('guardadas', todas.length, 'en', Object.keys(salida).length, 'títulos; en todo el mundo', todas.filter((x) => x.p === '*').length, '; descartadas', JSON.stringify(fuera));
