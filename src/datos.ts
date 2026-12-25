import { signal } from '@preact/signals';
import { CAMPOS, PAIS_MDL, deAnilist, deMdl } from './comun';
import { claveDe, carga, generado, historial, ruta, titulos } from './estado';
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

async function cargarArchivo(cat: Categoria): Promise<void> {
  const d = await pedir(`./data/${cat}.json?v=${Math.floor(Date.now() / 300000)}`);
  if (d.gen <= generado.value[cat]) return;
  aplicar(d.titulos, generado.value[cat] > 0);
  generado.value = { ...generado.value, [cat]: d.gen };
}

export async function cargar(cat: Categoria): Promise<void> {
  try {
    await cargarArchivo(cat);
    carga.value = { ...carga.value, [cat]: 'lista' };
  } catch {
    // Sin archivo todavía hay anime: AniList responde directo al navegador.
    try {
      if (cat === 'drama') throw new Error();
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
    const h = await pedir(`./data/historial-${cat}.json?v=${Math.floor(Date.now() / 300000)}`);
    historial.value = { ...historial.value, [cat]: h.t };
  } catch {
    // Sin historial la página funciona igual: solo falta la gráfica.
  }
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
  setInterval(() => visible() && void Promise.allSettled([cargarArchivo('anime'), cargarArchivo('drama')]), 600000);
  addEventListener('online', leer);
}

// ------------------------------------------------------------ búsqueda en las páginas de origen

export async function buscarFuera(cat: Categoria, q: string): Promise<Titulo[]> {
  if (cat === 'anime') {
    const r = await anilist(`query($q:String){Page(perPage:12){media(type:ANIME,isAdult:false,search:$q,sort:SEARCH_MATCH){${CAMPOS}}}}`, { q });
    return r.Page.media.map((m: any) => deAnilist(m, titulos.value.get(`a:${m.id}`)));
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
export const esChino = (pais: string) => pais in PAIS_MDL;

/** Asegura que un título esté en memoria aunque no venga en los datos recolectados. */
export async function traer(cat: Categoria, id: number, slug?: string): Promise<void> {
  if (cat === 'anime') await refrescarAnime([id]);
  else if (slug) await refrescarDrama(id, slug);
}
