import { effect, signal } from '@preact/signals';
import { CATEGORIAS, porId } from './categorias';
import { CAMPOS, PARTES, deAnilist, deFila, deMdl } from './comun';
import { aqui, claveDe, carga, donde, generado, historial, pais, ruta, titulos } from './estado';
import { votos } from './puntaje';
import type { Categoria, Titulo } from './tipos';

export const MDL = 'https://kuryana.tbdh.app';
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function pedir(url: string, o: RequestInit = {}, limite = 25000): Promise<any> {
  const r = await fetch(url, { ...o, signal: AbortSignal.timeout(limite) });
  if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { estado: r.status });
  return r.json();
}

/** AniList acepta 30 consultas por minuto: si se agota el cupo, se espera a que lo devuelva. */
let bloqueadoHasta = 0;
export async function anilist(query: string, variables: Record<string, unknown> = {}, token?: string): Promise<any> {
  if (Date.now() < bloqueadoHasta) await espera(bloqueadoHasta - Date.now());
  const r = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(20000),
  });
  if (r.status === 429) {
    bloqueadoHasta = Date.now() + 60000;
    throw new Error('AniList pidió esperar un minuto');
  }
  const j = await r.json();
  if (j.errors?.length) throw Object.assign(new Error(j.errors[0].message), { estado: r.status });
  return j.data;
}

// ------------------------------------------------------------ cambios en vivo

export interface Cambio {
  clave: string;
  t: string;
  votos: number;
  at: number;
}
/** Votos nuevos vistos desde que se abrió la página, el más reciente primero. */
export const cambios = signal<Cambio[]>([]);
export const ultimaLectura = signal(0);
export const sinConexion = signal(false);
/** Claves que acaban de cambiar, para señalarlas un momento. */
export const recientes = signal<ReadonlySet<string>>(new Set());
let apagar: ReturnType<typeof setTimeout>;

function aplicar(nuevos: Titulo[], enVivo: boolean): void {
  const m = new Map(titulos.value);
  const vistos: Cambio[] = [];
  for (const t of nuevos) {
    const c = claveDe(t);
    const antes = m.get(c);
    if (enVivo && antes) {
      const dv = votos(t) - votos(antes);
      if (dv !== 0 && votos(antes) > 0) vistos.push({ clave: c, t: t.t, votos: dv, at: Date.now() });
    }
    m.set(c, t);
  }
  titulos.value = m;
  if (vistos.length) {
    cambios.value = [...vistos, ...cambios.value].slice(0, 60);
    recientes.value = new Set(vistos.map((v) => v.clave));
    clearTimeout(apagar);
    apagar = setTimeout(() => (recientes.value = new Set()), 8000);
  }
}
export const agregar = (l: Titulo[]) => aplicar(l, false);

// ------------------------------------------------------------ carga inicial

const sello = () => Math.floor(Date.now() / 300000);
let fondos: Promise<Record<string, string>> | undefined;
let trailers: Promise<{ t: Record<string, [string | null, number]> }> | undefined;
/** Tráiler de cada título de la portada, ya comprobado: corre dentro de otra página. */
export const trailerDe = signal<Record<string, [string | null, number]>>({});
async function cargarArchivo(cat: Categoria): Promise<void> {
  // Las imágenes anchas de los dramas (y del anime que no tiene) llegan aparte.
  const anchas = cat === 'anime' || cat === 'drama' ? await (fondos ??= pedir('./data/fondos.json').catch(() => ({}))) : {};
  trailers ??= pedir(`./data/trailers.json?v=${sello()}`).catch(() => ({ t: {} }));
  const [d, conTrailer] = await Promise.all([pedir(`./data/${cat}.json?v=${sello()}`, {}, 40000), trailers]);
  if (trailerDe.peek() !== conTrailer.t) trailerDe.value = conTrailer.t;
  if (d.gen <= generado.value[cat]) return;
  for (const t of d.titulos) t.fondo ??= anchas[claveDe(t)];
  aplicar(d.titulos, generado.value[cat] > 0);
  generado.value = { ...generado.value, [cat]: d.gen };
}

/** El resto del catálogo: decenas de miles de títulos que llegan cuando lo primero ya está en pantalla. */
async function cargarResto(cat: Categoria): Promise<void> {
  await espera(2000);
  const traerParte = (n: string) => pedir(`./data/${cat}-mas${n}.json?v=${Math.floor(Date.now() / 3600000)}`, {}, 90000);
  const l: Titulo[] = [];
  if (cat === 'anime' || cat === 'drama') {
    const vacio = { eps: null, dur: null, prox: null, ini: null, fin: null, gen: [], pop: 0 };
    const anchas = await fondos!;
    for (const t of (await traerParte('')).titulos) l.push({ ...vacio, ...t, fondo: t.fondo ?? anchas[claveDe(t)] });
  } else {
    const { k } = porId[cat];
    const primera = await traerParte('-0');
    const otras = await Promise.all(Array.from({ length: primera.partes - 1 }, (_, i) => traerParte(`-${i + 1}`)));
    for (const d of [primera, ...otras]) {
      for (const f of d.filas) l.push(deFila(f, k as 'p' | 's', d.generos));
      // Entre parte y parte se suelta el navegador, para que la página siga respondiendo.
      await espera(0);
    }
  }
  const nuevos: Titulo[] = [];
  for (const t of l) {
    const ya = titulos.value.get(claveDe(t));
    // Lo que se abrió por un enlace antes de que llegara esto puede estar sin sus votos.
    if (!ya) nuevos.push(t);
    else if (!votos(ya) && votos(t)) nuevos.push({ ...t, fondo: ya.fondo, tra: ya.tra });
  }
  agregar(nuevos);
  completas.value = new Set([...completas.value, cat]);
}
/** Categorías que ya tienen su catálogo entero en la página. */
export const completas = signal<ReadonlySet<Categoria>>(new Set());

const pedidas = new Map<Categoria, Promise<void>>();
/** Trae una categoría la primera vez que hace falta. */
export function cargar(cat: Categoria): Promise<void> {
  let p = pedidas.get(cat);
  if (!p) pedidas.set(cat, (p = traerCategoria(cat)));
  return p;
}
async function traerCategoria(cat: Categoria): Promise<void> {
  try {
    await cargarArchivo(cat);
    carga.value = { ...carga.value, [cat]: 'lista' };
    // Sin este archivo la lista funciona igual, solo que más corta.
    void cargarResto(cat).catch(() => {});
  } catch {
    // Sin archivo todavía hay anime: AniList responde directo al navegador.
    try {
      if (cat !== 'anime') throw new Error();
      for (const f of ['status:RELEASING', 'status:FINISHED']) {
        const r = await anilist(`{Page(perPage:50){media(type:ANIME,isAdult:false,${f},sort:POPULARITY_DESC){${CAMPOS}}}}`);
        agregar(r.Page.media.map((m: any) => deAnilist(m)));
      }
      carga.value = { ...carga.value, anime: 'lista' };
    } catch {
      carga.value = { ...carga.value, [cat]: 'error' };
    }
  }
}

export async function cargarHistorial(cat: Categoria): Promise<void> {
  try {
    const h = await pedir(`./data/historial-${cat}.json?v=${sello()}`);
    historial.value = { ...historial.value, [cat]: h.t };
  } catch {
    // Sin historial la página funciona igual: solo falta la gráfica.
  }
}

/** Qué se puede ver aquí y en qué servicio está cada cosa en el país elegido. */
export function cargarDonde(): void {
  void pedir(`./data/aqui.json?v=${sello()}`).then((r) => (aqui.value = r)).catch(() => {});
  effect(() => {
    const p = pais.value;
    void pedir(`./data/ver-${p}.json?v=${sello()}`)
      .catch(() => ({}))
      .then((r) => p === pais.peek() && (donde.value = r));
  });
}

/** Sinopsis en español y reparto de una película o serie. */
const partes = new Map<string, Promise<Record<string, { s?: string; a?: string[] }>>>();
export async function detalle(t: { k: string; id: number }): Promise<{ s?: string; a?: string[] } | undefined> {
  const n = `${t.k}-${t.id % PARTES}`;
  if (!partes.has(n)) partes.set(n, pedir(`./data/detalle-${n}.json?v=${sello()}`).catch(() => ({})));
  return (await partes.get(n)!)[t.id];
}

// ------------------------------------------------------------ lectura continua

/** Claves de lo que se está viendo ahora mismo en la página. */
let enPantalla: string[] = [];
export const mostrar = (claves: string[]): void => {
  enPantalla = claves;
};

export async function refrescarAnime(ids: number[]): Promise<void> {
  for (let i = 0; i < ids.length; i += 50) {
    const r = await anilist(`query($i:[Int]){Page(perPage:50){media(id_in:$i,type:ANIME){${CAMPOS}}}}`, { i: ids.slice(i, i + 50) });
    aplicar(r.Page.media.map((m: any) => deAnilist(m, titulos.value.get(`a:${m.id}`))), true);
    ultimaLectura.value = Date.now();
    if (i + 50 < ids.length) await espera(2500);
  }
}

const votosKitsu = (a: any) => Object.values(a.ratingFrequencies ?? {}).reduce((s: number, n) => s + Number(n), 0);
async function refrescarKitsu(lista: Titulo[]): Promise<void> {
  const con = lista.filter((t) => t.kit);
  for (let i = 0; i < con.length; i += 20) {
    const g = con.slice(i, i + 20);
    const r = await pedir(
      `https://kitsu.io/api/edge/anime?filter[id]=${g.map((t) => t.kit).join(',')}&page[limit]=20&fields[anime]=averageRating,ratingFrequencies`,
    );
    const nuevos: Titulo[] = [];
    for (const a of r.data) {
      const t = titulos.value.get(claveDe(g.find((x) => x.kit === Number(a.id))!));
      if (t && a.attributes.averageRating)
        nuevos.push({ ...t, src: { ...t.src, kit: [Math.round(Number(a.attributes.averageRating) * 10) / 100, votosKitsu(a.attributes)] } });
    }
    aplicar(nuevos, true);
    await espera(400);
  }
}

/** Ficha completa de un drama; además de refrescar votos, trae reparto y sinopsis. */
export async function refrescarDrama(id: number, slug: string): Promise<any> {
  const r = await pedir(`${MDL}/v2/dramas/${slug}`);
  const previo = titulos.value.get(`d:${id}`);
  const base: Titulo = previo
    ? { ...previo, src: { ...previo.src } }
    : { k: 'd', id, slug, t: '', img: '', est: 'completo', eps: null, dur: null, prox: null, ini: null, fin: null, gen: [], pop: 0, src: {} };
  const t = deMdl(base, r.data);
  if (!previo) {
    const hoy = new Date().toISOString().slice(0, 10);
    t.est = !t.ini || t.ini > hoy ? 'proximo' : !t.fin || t.fin >= hoy ? 'emision' : 'completo';
    t.emi = t.est === 'completo' ? t.eps : null;
  }
  aplicar([t], true);
  ultimaLectura.value = Date.now();
  return r.data;
}

/** MyAnimeList se consulta a través de Jikan, que a veces no está disponible. */
let jikanCaido = false;
export async function refrescarMal(t: Titulo): Promise<void> {
  if (!t.mal || jikanCaido) return;
  try {
    const r = await pedir(`https://api.jikan.moe/v4/anime/${t.mal}`, {}, 7000);
    const a = titulos.value.get(claveDe(t));
    if (a && r.data?.score) aplicar([{ ...a, src: { ...a.src, mal: [r.data.score, r.data.scored_by ?? 0] } }], false);
  } catch (e) {
    if (!(e as { estado?: number }).estado) jikanCaido = true;
  }
}

let turno = 0;
export function iniciarLectura(): void {
  const visible = () => document.visibilityState === 'visible' && navigator.onLine;
  let ocupado = false;
  let vuelta = 0;
  const leer = async () => {
    if (!visible() || ocupado) return;
    ocupado = true;
    try {
      const claves = enPantalla.filter((c) => c.startsWith('a:')).slice(0, 150);
      if (ruta.value.cat === 'anime' && claves.length) {
        await refrescarAnime(claves.map((c) => Number(c.slice(2))));
        if (vuelta++ % 3 === 0) await refrescarKitsu(claves.map((c) => titulos.value.get(c)!).filter(Boolean));
      }
      sinConexion.value = false;
    } catch {
      sinConexion.value = true;
    } finally {
      ocupado = false;
    }
  };
  // Los dramas se leen de uno en uno: la fuente es un servicio pequeño y no conviene cargarla.
  const leerDrama = async () => {
    if (!visible() || ruta.value.cat !== 'drama') return;
    const claves = enPantalla.filter((c) => c.startsWith('d:'));
    if (!claves.length) return;
    const lista = claves.map((c) => titulos.value.get(c)).filter((t): t is Titulo => !!t?.slug);
    // Dos de cada tres turnos son para lo que está en emisión, que es lo que más se mueve.
    const aire = lista.filter((t) => t.est === 'emision');
    const grupo = turno % 3 !== 2 && aire.length ? aire : lista;
    const t = grupo[turno++ % grupo.length];
    try {
      if (t) await refrescarDrama(t.id, t.slug!);
      sinConexion.value = false;
    } catch {
      sinConexion.value = true;
    }
  };
  setTimeout(leer, 2500);
  setInterval(leer, 60000);
  setTimeout(leerDrama, 2500);
  setInterval(leerDrama, 7000);
  setInterval(() => visible() && void Promise.allSettled(CATEGORIAS.filter((c) => pedidas.has(c.id)).map((c) => cargarArchivo(c.id))), 600000);
  addEventListener('online', leer);
}

// ------------------------------------------------------------ búsqueda en las páginas de origen

export async function buscarFuera(cat: Categoria, q: string): Promise<Titulo[]> {
  if (cat === 'anime') {
    const r = await anilist(`query($q:String){Page(perPage:12){media(type:ANIME,isAdult:false,search:$q,sort:SEARCH_MATCH){${CAMPOS}}}}`, { q });
    return r.Page.media.map((m: any) => deAnilist(m, titulos.value.get(`a:${m.id}`)));
  }
  if (cat !== 'drama') {
    const r = await pedir(`${CINEMETA}/catalog/${cat === 'peliculas' ? 'movie' : 'series'}/top/search=${encodeURIComponent(q)}.json`);
    return (r.metas ?? []).slice(0, 12).map((m: any) => titulos.value.get(claveDe({ k: porId[cat].k, id: idImdb(m.id) })) ?? deCinemeta(m, cat));
  }
  const r = await pedir(`${MDL}/search/q/${encodeURIComponent(q)}`);
  const tipos: Record<string, string> = { 'Chinese Drama': 'CN', 'Taiwanese Drama': 'TW', 'Hong Kong Drama': 'HK' };
  return (r.results?.dramas ?? [])
    .filter((d: any) => tipos[d.type])
    .map((d: any): Titulo => {
      const id = Number(d.mdl_id.replace('mdl-', ''));
      const ya = titulos.value.get(`d:${id}`);
      if (ya) return ya;
      const eps = Number(/(\d+) episode/.exec(d.series || '')?.[1]) || null;
      const anio = d.year ? String(d.year) : null;
      return {
        k: 'd', id, slug: d.slug, t: d.title, img: d.thumb.replace(/_4s\.jpg.*$/, '_4c.jpg'), org: tipos[d.type], eps, dur: null, prox: null,
        est: anio && Number(anio) < new Date().getFullYear() ? 'completo' : 'emision', ini: anio, fin: anio, gen: [], pop: 0, fmt: 'Serie',
        src: {},
      };
    });
}

// ------------------------------------------------------------ películas y series fuera de los datos

const CINEMETA = 'https://v3-cinemeta.strem.io';
const idImdb = (tt: string) => Number(tt.replace(/\D/g, ''));
export const imdbDe = (t: { id: number; imdb?: string }) => t.imdb ?? `tt${String(t.id).padStart(7, '0')}`;
const GEN: Record<string, string> = { 'Science Fiction': 'Sci-Fi', History: 'Historical', 'Reality-TV': 'Reality' };
/** Cinemeta da la nota de IMDb pero no los votos, así que estos títulos no entran en la tier list. */
function deCinemeta(m: any, cat: Categoria): Titulo {
  const [ini, fin] = (m.year ?? m.releaseInfo ?? '').split(/[–-]/).map((x: string) => x.trim());
  const estreno: string | null = m.released?.slice(0, 10) ?? (ini || null);
  const peli = cat === 'peliculas';
  const futuro = !!estreno && estreno > new Date().toISOString().slice(0, 10);
  const eps = (m.videos ?? []).filter((v: any) => v.season > 0).length || null;
  return {
    k: peli ? 'p' : 's', id: idImdb(m.id), imdb: m.id, t: m.name, img: (m.poster ?? '').replace('/small/', '/medium/'), fondo: m.background, tra: m.trailers?.[0]?.source,
    est: futuro ? 'proximo' : peli || fin || m.status === 'Ended' ? 'completo' : 'pausa', fmt: peli ? 'Película' : 'Serie', eps: peli ? 1 : eps, emi: null,
    dur: Number.parseInt(m.runtime, 10) || null, prox: null, ini: estreno, fin: peli ? estreno : fin || null, gen: (m.genres ?? m.genre ?? []).map((g: string) => GEN[g] ?? g),
    pop: 0, src: m.imdbRating ? { imdb: [Number(m.imdbRating), 0] } : {},
  };
}
/** Ficha de Cinemeta: tráiler, dirección y premios. Si el título no está en los datos, también lo crea. */
export async function fichaCine(cat: Categoria, id: number): Promise<any> {
  const { k } = porId[cat];
  const r = await pedir(`${CINEMETA}/meta/${k === 'p' ? 'movie' : 'series'}/${imdbDe(titulos.value.get(claveDe({ k, id })) ?? { id })}.json`);
  if (r.meta?.name && !titulos.value.has(claveDe({ k, id }))) agregar([deCinemeta(r.meta, cat)]);
  return r.meta;
}

/** Asegura que un título esté en memoria aunque no venga en los datos recolectados. */
export async function traer(cat: Categoria, id: number, slug?: string): Promise<void> {
  if (cat === 'anime') await refrescarAnime([id]);
  else if (cat !== 'drama') await fichaCine(cat, id);
  else if (slug) await refrescarDrama(id, slug);
}
