// Recolecta calificaciones, votos, calendario y dónde ver gratis, y deja JSON listos para la página.
// Se ejecuta varias veces al día en GitHub Actions, como mucho cada media hora; cada pasada parte de lo que dejó la anterior.
//
//   node tools/recolectar.mjs                 todo
//   node tools/recolectar.mjs anime drama     solo esas partes: anime, drama, cine
import { mkdir } from 'node:fs/promises';
import { CAMPOS, deAnilist, deMdl, fechaMdl } from '../src/comun.js';
import { recolectarCine } from './cine.mjs';
import { alcanza } from './trailers.mjs';
import { AHORA, CARPETA, DIA, DIAS_HISTORIAL, HORA, enParalelo, espera, guardar, json, leer, limpio, log, tvmaze } from './util.mjs';

// ---------------------------------------------------------------- anime

async function anilist(query, variables) {
  const r = await json('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  if (r?.errors) throw new Error(`AniList: ${r.errors[0].message}`);
  return r.data;
}

function temporadas() {
  const nombres = ['WINTER', 'SPRING', 'SUMMER', 'FALL'];
  const d = new Date();
  const i = d.getUTCFullYear() * 4 + Math.floor(d.getUTCMonth() / 3);
  return [-1, 0, 1].map((x) => ({ season: nombres[(i + x) % 4], year: Math.floor((i + x) / 4) }));
}

/** Una página de 50 anime. AniList permite 30 consultas por minuto. */
async function paginaAnime(filtro, pagina) {
  const inicio = Date.now();
  try {
    const d = await anilist(
      `query($p:Int){Page(page:$p,perPage:50){pageInfo{hasNextPage} media(type:ANIME,isAdult:false,${filtro}){${CAMPOS}}}}`,
      { p: pagina },
    );
    return { hayMas: d.Page.pageInfo.hasNextPage, media: d.Page.media.filter((m) => m.format !== 'MUSIC') };
  } finally {
    await espera(Math.max(0, 2100 - (Date.now() - inicio)));
  }
}

/** Lo que se ve primero: lo que está al aire, lo que viene, lo más popular y lo mejor calificado. */
async function recolectarAnime() {
  const previo = await leer('anime.json', { titulos: [] });
  const mapa = new Map(previo.titulos.map((t) => [t.id, t]));
  const [ant, act, sig] = temporadas();
  const paginas = (filtro, n) => Array.from({ length: n }, (_, i) => [filtro, i + 1]);
  const consultas = [
    ...paginas('status:RELEASING,sort:POPULARITY_DESC', 4),
    ...paginas(`season:${act.season},seasonYear:${act.year},sort:POPULARITY_DESC`, 2),
    ...paginas(`season:${ant.season},seasonYear:${ant.year},sort:POPULARITY_DESC`, 2),
    ...paginas(`season:${sig.season},seasonYear:${sig.year},sort:POPULARITY_DESC`, 1),
    ...paginas('status:NOT_YET_RELEASED,sort:POPULARITY_DESC', 1),
    ...paginas('sort:POPULARITY_DESC', 8),
    ...paginas('sort:SCORE_DESC', 4),
    ...paginas('countryOfOrigin:"CN",sort:POPULARITY_DESC', 2),
  ];
  const vistos = new Set();
  let fallos = 0;
  for (const [filtro, pagina] of consultas) {
    try {
      for (const m of (await paginaAnime(filtro, pagina)).media) {
        vistos.add(m.id);
        mapa.set(m.id, deAnilist(m, mapa.get(m.id)));
      }
    } catch (e) {
      fallos++;
      log('  fallo:', e.message);
    }
  }
  log(`anime: ${vistos.size} títulos de AniList, ${fallos} consultas fallidas`);
  // Si algo falló se conserva lo anterior; si no, salen los que ya no aparecen en ninguna lista.
  const titulos = [...mapa.values()].filter((t) => fallos > 0 || vistos.has(t.id));

  await Promise.all([sumarKitsu(titulos, previo), sumarMal(titulos, previo)]);
  const salida = { gen: AHORA, kitDia: previo.kitDia, malDia: previo.malDia, titulos };
  await guardar('anime.json', salida);
  const puestos = new Set(titulos.map((t) => t.id));
  await recolectarResto(puestos, [...mapa.values()].filter((t) => !puestos.has(t.id)));
  return titulos;
}

// El resto del catálogo: todo anime que más de mil personas tienen en su lista de AniList. Son muchos para leerlos
// en cada pasada, así que van por tramos de años: primero los que falten y después el que lleve más tiempo sin leer.
const GENTE = 1000;
const TRAMOS = [1900, 1990, 1998, 2003, 2006, 2009, 2012, 2014, 2016, 2018, 2020, 2022, 2024, new Date().getUTCFullYear() + 5];

/** `salen` son los que dejaron la lista principal en esta pasada: se quedan en el resto hasta que toque su tramo. */
async function recolectarResto(puestos, salen) {
  const previo = await leer('anime-mas.json', { tramos: {}, titulos: [] });
  const mapa = new Map([...salen, ...previo.titulos].map((t) => [t.id, t]));
  const de = (t) => (t.ini ? TRAMOS.findLast((a) => a <= Number(t.ini.slice(0, 4))) : 0);
  const todos = [
    // Lo anunciado que todavía no tiene fecha no cae en ningún año.
    { desde: 0, cuales: 'status:NOT_YET_RELEASED' },
    ...TRAMOS.slice(0, -1).map((desde, i) => ({ desde, cuales: `startDate_greater:${desde * 10000 - 1},startDate_lesser:${TRAMOS[i + 1] * 10000}` })),
  ].map((x) => ({ ...x, leido: previo.tramos[x.desde] ?? 0 }));
  const nuevos = todos.filter((x) => !x.leido);
  const tocan = nuevos.length ? nuevos : todos.sort((a, b) => a.leido - b.leido).slice(0, 1);
  // Con tope de tiempo: lo que falte sigue en la próxima pasada.
  const limite = Date.now() + 9 * 60000;
  const kitsu = [];
  for (const { desde, cuales } of tocan) {
    if (Date.now() > limite) break;
    const filtro = `popularity_greater:${GENTE},${cuales},sort:POPULARITY_DESC`;
    const l = [];
    try {
      for (let p = 1, hayMas = true; hayMas && p <= 100; p++) {
        const r = await paginaAnime(filtro, p);
        hayMas = r.hayMas;
        l.push(...r.media.map((m) => deAnilist(m, mapa.get(m.id))));
      }
    } catch (e) {
      log('  fallo:', e.message);
      continue;
    }
    for (const t of mapa.values()) if (de(t) === desde) mapa.delete(t.id);
    for (const t of l) mapa.set(t.id, t);
    previo.tramos[desde] = AHORA;
    kitsu.push(sumarKitsu(l, { kitDia: 0 }).catch((e) => log('  fallo:', e.message)));
  }
  await Promise.all(kitsu);
  const titulos = [...mapa.values()].filter((t) => !puestos.has(t.id)).map(ligero);
  await guardar('anime-mas.json', { gen: AHORA, tramos: previo.tramos, titulos });
  log(`anime: ${titulos.length} títulos más en el resto del catálogo, ${tocan.length} tramos leídos`);
}

/** Sin los campos vacíos, y sin imagen ancha ni tráiler si no puede salir en la portada: la ficha los pide al abrirse. */
function ligero(t) {
  const { k, tend, fondo, tra, ...x } = t;
  if (alcanza(t)) Object.assign(x, { fondo, tra });
  if (!x.gen?.length) delete x.gen;
  return Object.fromEntries([['k', k], ...Object.entries(x).filter(([, v]) => v !== null && v !== undefined)]);
}

const votosKitsu = (a) => Object.values(a.ratingFrequencies ?? {}).reduce((s, n) => s + Number(n), 0);

async function sumarKitsu(titulos, previo) {
  const porId = new Map(titulos.map((t) => [String(t.id), t]));
  const trozos = (l) => Array.from({ length: Math.ceil(l.length / 20) }, (_, i) => l.slice(i * 20, i * 20 + 20));
  const poner = (t, a) => {
    if (a?.averageRating) t.src.kit = [Math.round(Number(a.averageRating) * 10) / 100, votosKitsu(a)];
  };
  const nuevos = titulos.filter((t) => t.kit === undefined);
  await enParalelo(trozos(nuevos), 3, async (g) => {
    const r = await json(
      `https://kitsu.io/api/edge/mappings?filter[externalSite]=anilist/anime&filter[externalId]=${g.map((t) => t.id).join(',')}` +
        '&include=item&page[limit]=20&fields[anime]=averageRating,ratingFrequencies',
    );
    const anime = new Map((r.included ?? []).map((a) => [a.id, a.attributes]));
    for (const m of r.data) {
      const t = porId.get(m.attributes.externalId);
      const id = m.relationships.item.data?.id;
      if (!t || !id) continue;
      t.kit = Number(id);
      poner(t, anime.get(id));
    }
    // 0 = Kitsu no lo tiene: no se vuelve a preguntar en cada pasada.
    for (const t of g) t.kit ??= 0;
  });
  const completo = previo.kitDia !== DIA;
  const refrescar = titulos.filter((t) => t.kit > 0 && !nuevos.includes(t) && (completo || t.est === 'emision'));
  const porKitsu = new Map(refrescar.map((t) => [String(t.kit), t]));
  await enParalelo(trozos(refrescar), 3, async (g) => {
    const r = await json(
      `https://kitsu.io/api/edge/anime?filter[id]=${g.map((t) => t.kit).join(',')}&page[limit]=20&fields[anime]=averageRating,ratingFrequencies`,
    );
    for (const a of r.data) poner(porKitsu.get(a.id), a.attributes);
  });
  previo.kitDia = DIA;
  log(`anime: Kitsu, ${titulos.filter((t) => t.src.kit).length} con calificación`);
}

async function sumarMal(titulos, previo) {
  if (previo.malDia === DIA) return;
  const porMal = new Map(titulos.filter((t) => t.mal).map((t) => [t.mal, t]));
  const rutas = [
    ...[1, 2, 3, 4].map((p) => `seasons/now?page=${p}`),
    ...Array.from({ length: 14 }, (_, i) => `top/anime?filter=bypopularity&page=${i + 1}`),
    ...Array.from({ length: 6 }, (_, i) => `top/anime?page=${i + 1}`),
  ];
  let n = 0;
  try {
    for (const ruta of rutas) {
      const r = await json(`https://api.jikan.moe/v4/${ruta}`, { limite: 12000 }, 2);
      for (const a of r?.data ?? []) {
        const t = porMal.get(a.mal_id);
        if (t && a.score) {
          t.src.mal = [a.score, a.scored_by ?? 0];
          n++;
        }
      }
      await espera(1100);
    }
    previo.malDia = DIA;
  } catch (e) {
    log('  MyAnimeList (Jikan) no responde, se conserva lo anterior:', e.message);
  }
  log(`anime: MyAnimeList, ${n} calificaciones`);
}

// ---------------------------------------------------------------- dramas

const MDL = 'https://kuryana.tbdh.app';
const PAIS = { 'Chinese Drama': 'CN', 'Taiwanese Drama': 'TW', 'Hong Kong Drama': 'HK' };
const DESFASE = { 'Asia/Shanghai': 8, 'Asia/Taipei': 8, 'Asia/Hong_Kong': 8, 'Asia/Bangkok': 7, 'Asia/Tokyo': 9, 'Asia/Seoul': 9 };
/** "December 24, 2026 9:00 PM" en la zona dada -> segundos UTC. */
function instante(s, zona) {
  const d = fechaMdl(s);
  const h = /(\d{1,2}):(\d{2})\s*(AM|PM)/.exec(s);
  if (!d || d.length < 10) return null;
  const hora = h ? (Number(h[1]) % 12) + (h[3] === 'PM' ? 12 : 0) : 12;
  return Date.parse(`${d}T00:00:00Z`) / 1000 + (hora - (DESFASE[zona] ?? 8)) * HORA + (h ? Number(h[2]) * 60 : 0);
}
/** Antes de esto MyDramaList casi no tiene dramas chinos. */
const PRIMER_ANIO = 1970;

async function recolectarDramas() {
  const previo = await leer('drama.json', { titulos: [], trimestres: {} });
  const mapa = new Map(previo.titulos.map((t) => [t.id, t]));
  // El resto del catálogo: los que casi nadie sigue. Se guardan aparte y sus fichas se leen de a poco.
  const mas = await leer('drama-mas.json', { titulos: [], trimestres: {} });
  const otros = new Map(mas.titulos.map((t) => [t.id, t]));
  const { trimestres } = mas;

  // 1. Qué dramas hay: una lista por trimestre. Los antiguos se repasan de vez en cuando.
  const d = new Date();
  const actual = d.getUTCFullYear() * 4 + Math.floor(d.getUTCMonth() / 3);
  const claves = Array.from({ length: actual + 4 - PRIMER_ANIO * 4 + 1 }, (_, i) => PRIMER_ANIO * 4 + i);
  const pendientes = claves.filter((q) => !trimestres[q]);
  const viejos = claves.filter((q) => trimestres[q] && q < actual - 1).sort((a, b) => trimestres[a] - trimestres[b]);
  const recientes = claves.filter((q) => q >= actual - 1 && AHORA - (trimestres[q] ?? 0) > 3 * HORA);
  const pedir = [...new Set([...recientes, ...pendientes.reverse(), ...viejos.slice(0, 4)])];
  // La fuente tarda varios segundos por trimestre. Lo que no quepa en este rato sigue en la próxima pasada.
  const hasta = Date.now() + 5 * 60000;
  await enParalelo(pedir, 4, async (q) => {
    if (Date.now() > hasta) return;
    const lista = await json(`${MDL}/seasonal/${Math.floor(q / 4)}/${(q % 4) + 1}`);
    for (const x of lista ?? []) {
      if (!PAIS[x.type]) continue;
      const entra = mapa.has(x.id) || (x.popularity && x.popularity <= (q >= actual - 1 ? 16000 : 3200));
      const t = mapa.get(x.id) ?? otros.get(x.id) ?? { k: 'd', id: x.id, src: {}, rev: 0 };
      t.slug = x.url.replace(/^\//, '');
      t.t = x.title;
      t.img = x.cover;
      t.org = PAIS[x.type];
      t.gen = x.genres;
      t.ini ??= fechaMdl(x.released);
      t.rkPop = x.popularity ?? undefined;
      if (x.rating) t.src.mdl = [x.rating, t.src.mdl?.[1] ?? 0];
      (entra ? mapa : otros).set(x.id, t);
    }
    trimestres[q] = AHORA;
  });
  log(`dramas: ${mapa.size} principales y ${otros.size} más, en ${Object.keys(trimestres).length} de ${claves.length} trimestres`);

  // 2. Episodios de los próximos días con su hora.
  const agenda = new Map();
  try {
    for (const dia of await json(`${MDL}/schedule`)) {
      for (const i of dia.items) {
        // Lo que tiene episodios esta semana se sigue de cerca, lo conozca mucha gente o no.
        if (otros.has(i.id)) mapa.set(i.id, otros.get(i.id));
        if (!mapa.has(i.id)) continue;
        const l = agenda.get(i.id) ?? new Map();
        for (const e of i.episodes) {
          const ep = Number(/(\d+)\s*$/.exec(e.title)?.[1]);
          const at = instante(e.date, i.timezone);
          if (ep && at) l.set(ep, at);
        }
        agenda.set(i.id, l);
      }
    }
  } catch (e) {
    log('  fallo:', e.message);
  }

  // 3. Fichas: primero lo que está en emisión, luego lo que lleva más tiempo sin revisar.
  const todos = [...mapa.values()];
  const urgentes = todos.filter((t) => agenda.has(t.id) || t.est === 'emision' || !t.rev);
  const resto = todos.filter((t) => !urgentes.includes(t)).sort((a, b) => a.rev - b.rev).slice(0, 40);
  const fallosFicha = await enParalelo([...urgentes, ...resto], 5, async (t) => {
    const r = await json(`${MDL}/v2/dramas/${t.slug}`);
    if (r === null) {
      mapa.delete(t.id);
      return;
    }
    deMdl(t, r.data);
    t.rev = AHORA;
  });
  log(`dramas: ${urgentes.length + resto.length} fichas, ${fallosFicha} fallos`);

  // 4. Estado y próximo episodio.
  const hoy = new Date(AHORA * 1000 + 8 * HORA * 1000).toISOString().slice(0, 10);
  const enEmision = [];
  for (const t of mapa.values()) {
    const eps = agenda.get(t.id);
    if (eps) t.ag = Object.fromEntries(eps);
    else if (t.ag && Object.values(t.ag).every((at) => at < AHORA - 2 * 86400)) delete t.ag;
    const futuros = Object.entries(t.ag ?? {}).filter(([, at]) => at > AHORA);
    if (!t.ini || t.ini.length < 10) t.est = t.ini && t.ini < hoy.slice(0, 4) ? 'completo' : 'proximo';
    else if (t.ini > hoy) t.est = 'proximo';
    else if (futuros.length || (t.fin && t.fin.length === 10 && t.fin >= hoy)) t.est = 'emision';
    else if (t.fin) t.est = 'completo';
    else t.est = AHORA - Date.parse(t.ini) / 1000 > 200 * 86400 ? 'completo' : 'emision';
    if (t.est === 'emision') enEmision.push(t);
  }
  // Los capítulos ya emitidos salen de la lista de episodios de cada drama.
  await enParalelo(enEmision.filter((t) => AHORA - (t.revEp ?? 0) > 3 * HORA), 5, async (t) => {
    const r = await json(`${MDL}/v2/dramas/${t.slug}/episodes`);
    t.fe = (r?.data?.episodes ?? []).map((e) => fechaMdl(e.air_date));
    t.revEp = AHORA;
  });
  for (const t of mapa.values()) {
    if (t.est !== 'emision' && t.est !== 'proximo') {
      t.prox = null;
      t.emi = t.eps;
      delete t.fe;
      delete t.revEp;
      delete t.ag;
      delete t.cad;
      continue;
    }
    // Hora habitual: la del último episodio con hora conocida; si no, mediodía de China.
    const horas = Object.values(t.ag ?? {});
    const hora = horas.length ? (((horas[0] + 8 * HORA) % 86400) + 86400) % 86400 : 12 * HORA;
    const cal = new Map((t.fe ?? []).map((f, i) => [i + 1, f?.length === 10 ? Date.parse(f) / 1000 - 8 * HORA + hora : null]));
    for (const [ep, at] of Object.entries(t.ag ?? {})) cal.set(Number(ep), at);
    const conFecha = [...cal].filter(([, at]) => at).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    const pasados = conFecha.filter(([, at]) => at <= AHORA);
    t.emi = pasados.length ? Math.max(...pasados.map(([ep]) => ep)) : 0;
    // Algunas agendas repiten capítulos viejos para quien ve gratis: solo cuentan los que siguen.
    const futuros = conFecha.filter(([ep, at]) => at > AHORA && ep > t.emi);
    if (t.est === 'emision' && !t.emi && futuros.length) t.est = 'proximo';
    t.cad = cadenciaDrama(conFecha);
    if (futuros.length) {
      const at = futuros[0][1];
      const juntos = futuros.filter(([, x]) => x === at).map(([ep]) => ep);
      t.prox = { ep: Math.min(...juntos), at, ...(juntos.length > 1 ? { hasta: Math.max(...juntos) } : {}), ...(horas.length ? {} : { aprox: 1 }) };
    } else if (t.est === 'proximo' && t.ini?.length === 10) {
      t.prox = { ep: 1, at: Date.parse(t.ini) / 1000 - 8 * HORA + 12 * HORA, aprox: 1 };
    } else t.prox = null;
    // Ya salió el último capítulo aunque la ficha todavía no lo diga.
    if (t.est === 'emision' && !futuros.length && t.eps && t.emi >= t.eps) t.est = 'completo';
  }

  const titulos = [...mapa.values()].filter((t) => t.rev);
  for (const t of titulos) otros.delete(t.id);
  // Se guarda antes de cotejar con las otras páginas, que es lo más lento y lo menos urgente.
  await guardar('drama.json', { gen: AHORA, titulos });
  await Promise.all([sumarOtrasFuentes(titulos), fichasDelResto(otros, hoy)]);
  await guardar('drama.json', { gen: AHORA, titulos });
  await guardar('drama-mas.json', { gen: AHORA, trimestres, titulos: [...otros.values()].map(ligero) });
  return titulos;
}

/** Los votos de cada drama solo están en su ficha. Son miles y la fuente es un servicio pequeño: van por turnos, primero los más conocidos. */
async function fichasDelResto(otros, hoy) {
  const puesto = (t) => t.rkPop ?? (t.src.mdl ? 1e6 : 2e6);
  const cola = [
    ...[...otros.values()].filter((t) => !t.rev).sort((a, b) => puesto(a) - puesto(b)),
    ...[...otros.values()].filter((t) => t.rev && AHORA - t.rev > 7 * 86400).sort((a, b) => a.rev - b.rev).slice(0, 60),
  ];
  const limite = Date.now() + 5 * 60000;
  let hechas = 0;
  const fallos = await enParalelo(cola, 4, async (t) => {
    if (Date.now() > limite) return;
    const r = await json(`${MDL}/v2/dramas/${t.slug}`, {}, 2);
    if (r === null) return void otros.delete(t.id);
    deMdl(t, r.data);
    t.rev = AHORA;
    hechas++;
  });
  for (const t of otros.values()) {
    const anio = t.ini?.slice(0, 4);
    if (!t.ini || (t.ini.length < 10 ? anio >= hoy.slice(0, 4) : t.ini > hoy)) t.est = 'proximo';
    else t.est = t.ini.length === 10 && !(t.fin && t.fin < hoy) && AHORA - Date.parse(t.ini) / 1000 < 100 * 86400 ? 'emision' : 'completo';
    t.emi = t.est === 'completo' ? t.eps : undefined;
    t.prox = t.est === 'proximo' && t.ini?.length === 10 ? { ep: 1, at: Date.parse(t.ini) / 1000 + 4 * HORA, aprox: 1 } : null;
  }
  log(`dramas: ${hechas} fichas del resto, faltan ${[...otros.values()].filter((t) => !t.rev).length}, ${fallos} fallos`);
}

/** Cuántos episodios salen por semana y en qué días, mirando los siete días más próximos con datos. */
function cadenciaDrama(conFecha) {
  if (conFecha.length < 3) return undefined;
  const ultimo = conFecha.at(-1)[1];
  const desde = Math.min(AHORA, ultimo - 6 * 86400);
  const semana = conFecha.filter(([, at]) => at >= desde && at < desde + 7 * 86400);
  if (!semana.length) return undefined;
  const dias = [...new Set(semana.map(([, at]) => new Date((at + 8 * HORA) * 1000).getUTCDay()))].sort();
  return { eps: semana.length, dias };
}

async function sumarOtrasFuentes(titulos) {
  const cola = titulos.filter((t) => t.rev && t.t2 && t.ini).sort((a, b) => (a.revOt ?? 0) - (b.revOt ?? 0));
  const lote = [...cola.filter((t) => !t.revOt).slice(0, 200), ...cola.filter((t) => t.revOt && AHORA - t.revOt > 20 * HORA).slice(0, 60)];
  await enParalelo(lote, 4, async (t) => {
    const anio = Number(t.ini.slice(0, 4));
    const [b, v] = await Promise.all([
      json('https://api.bgm.tv/v0/search/subjects?limit=8', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keyword: t.t2, filter: { type: [6], air_date: [`>=${anio - 1}-06-01`, `<${anio + 1}-07-01`] } }),
      }).catch(() => undefined),
      t.tvm === undefined
        ? tvmaze(`search/shows?q=${encodeURIComponent(t.t)}`).catch(() => undefined)
        : t.tvm
          ? tvmaze(`shows/${t.tvm}`).then((show) => (show ? [{ show }] : [])).catch(() => undefined)
          : [],
    ]);
    const nombre = limpio(t.t2);
    const s = (b?.data ?? []).find((x) => limpio(x.name) === nombre || limpio(x.name_cn) === nombre);
    if (s) {
      t.bgm = s.id;
      if (s.rating?.total) t.src.bgm = [s.rating.score, s.rating.total];
    }
    if (v) {
      const m = v.find(
        ({ show }) =>
          show.id === t.tvm ||
          (show.language === 'Chinese' && limpio(show.name) === limpio(t.t) && Math.abs(Number(show.premiered?.slice(0, 4)) - anio) <= 1),
      )?.show;
      t.tvm = m?.id ?? t.tvm ?? 0;
      if (m) {
        t.imdb = m.externals?.imdb ?? undefined;
        if (m.rating?.average) t.src.tvm = [m.rating.average, 0];
      }
    }
    t.revOt = AHORA;
  });
  log(`dramas: ${lote.length} cotejados con Bangumi y TVmaze`);
}

// ---------------------------------------------------------------- historial

/** Una foto diaria de [calificación x100, votos] por título, para dibujar cómo se mueve cada uno. */
async function anotarHistorial(clave, titulos, fuente) {
  const nombre = `historial-${clave}.json`;
  const h = await leer(nombre, { t: {} });
  for (const t of titulos) {
    const s = t.src[fuente];
    if (!s?.[1]) continue;
    const l = (h.t[t.id] ??= []);
    const punto = [DIA, Math.round(s[0] * 100), s[1]];
    // Dentro del mismo día manda la primera foto: así "hoy" se compara siempre con el inicio del día.
    if (l.at(-1)?.[0] !== DIA) l.push(punto);
    while (l.length && l[0][0] < DIA - DIAS_HISTORIAL) l.shift();
  }
  const vivos = new Set(titulos.map((t) => String(t.id)));
  for (const id of Object.keys(h.t)) if (!vivos.has(id)) delete h.t[id];
  await guardar(nombre, h);
}

// ---------------------------------------------------------------- inicio

await mkdir(CARPETA, { recursive: true });
const cuales = process.argv.slice(2);
const toca = (n) => !cuales.length || cuales.includes(n);
const cine = async () => {
  const { peliculas, series } = await recolectarCine();
  await anotarHistorial('peliculas', peliculas, 'imdb');
  await anotarHistorial('series', series, 'imdb');
};
// Busca dónde ver también el anime y los dramas: le sirven los de la pasada anterior, y solo la primera vez los espera.
const hayListas = (await leer('anime.json', null)) && (await leer('drama.json', null));
const partes = [
  toca('anime') && recolectarAnime().then((l) => anotarHistorial('anime', l, 'al')),
  toca('drama') && recolectarDramas().then((l) => anotarHistorial('drama', l, 'mdl')),
];
if (toca('cine')) partes.push(hayListas ? cine() : Promise.allSettled(partes).then(cine));
const res = await Promise.allSettled(partes);
for (const r of res) if (r.status === 'rejected') log('ERROR', r.reason);
log('listo');
if (res.every((r) => r.status === 'rejected')) process.exit(1);
