import { PAIS_MDL } from './comun';
import { signal } from '@preact/signals';
import { MDL, anilist, pedir } from './datos';
import { avisar, guardarLocal, leerLocal, titulos } from './estado';
import { descargar, escucharCambios, lista, mezclar } from './lista';
import type { Entrada, EstadoLista } from './tipos';

const ahora = () => Math.floor(Date.now() / 1000);
const resumen = (r: { agregadas: number; actualizadas: number }, extra = '') =>
  `${r.agregadas} títulos agregados y ${r.actualizadas} actualizados.${extra}`;

// ------------------------------------------------------------ AniList

const DE_ANILIST: Record<string, EstadoLista> = {
  CURRENT: 'viendo', REPEATING: 'viendo', PLANNING: 'pendiente', COMPLETED: 'completado', PAUSED: 'pausado', DROPPED: 'abandonado',
};
const A_ANILIST: Record<EstadoLista, string> = {
  viendo: 'CURRENT', pendiente: 'PLANNING', completado: 'COMPLETED', pausado: 'PAUSED', abandonado: 'DROPPED',
};

interface Sesion {
  token: string;
  nombre: string;
  vence: number;
}
export const sesion = signal<Sesion | null>(leerLocal<Sesion | null>('anilist', null));
export const clientId = signal<string>(leerLocal('anilist-cliente', ''));
/** La dirección que hay que registrar en AniList como "Redirect URL". */
export const direccion = location.origin + location.pathname;

export async function importarAniList(usuario: string, token?: string): Promise<string> {
  const r = await anilist(
    `query($u:String){MediaListCollection(userName:$u,type:ANIME){lists{isCustomList entries{status progress updatedAt score(format:POINT_10)
      media{id idMal episodes title{romaji english} coverImage{large}}}}}}`,
    { u: usuario },
    token,
  ).catch((e) => {
    throw new Error(e.estado === 404 ? `AniList no tiene un usuario "${usuario}".` : /private/i.test(e.message) ? 'Esa lista es privada.' : `AniList no respondió: ${e.message}`);
  });
  const vistas = new Map<string, Entrada>();
  for (const l of r.MediaListCollection.lists)
    for (const e of l.entries)
      vistas.set(`a:${e.media.id}`, {
        clave: `a:${e.media.id}`, estado: DE_ANILIST[e.status] ?? 'pendiente', progreso: e.progress ?? 0, nota: e.score ?? 0,
        cambio: e.updatedAt || ahora(), t: e.media.title.english || e.media.title.romaji, img: e.media.coverImage.large,
        eps: e.media.episodes, mal: e.media.idMal ?? undefined,
      });
  return resumen(mezclar([...vistas.values()]));
}

export function conectarAniList(id: string): void {
  clientId.value = id.trim();
  guardarLocal('anilist-cliente', clientId.value);
  location.href = `https://anilist.co/api/v2/oauth/authorize?client_id=${encodeURIComponent(clientId.value)}&response_type=token`;
}
export function desconectarAniList(): void {
  sesion.value = null;
  guardarLocal('anilist', null);
  avisar('AniList desconectado. Tu lista sigue guardada en este navegador.');
}

/** AniList devuelve a la página con la llave de acceso en la dirección: se guarda y se limpia. */
export async function recibirAniList(): Promise<void> {
  const p = new URLSearchParams(location.hash.slice(1));
  const token = p.get('access_token');
  if (token) {
    history.replaceState(null, '', `${location.pathname}#/anime/lista`);
    dispatchEvent(new HashChangeEvent('hashchange'));
    try {
      const r = await anilist('{Viewer{name}}', {}, token);
      sesion.value = { token, nombre: r.Viewer.name, vence: ahora() + Number(p.get('expires_in') ?? 31536000) };
      guardarLocal('anilist', sesion.value);
      avisar(`AniList conectado como ${r.Viewer.name}. ${await importarAniList(r.Viewer.name, token)}`);
    } catch (e) {
      avisar(`No se pudo conectar AniList: ${(e as Error).message}`);
    }
  } else if (sesion.value && sesion.value.vence < ahora()) {
    sesion.value = null;
    guardarLocal('anilist', null);
    avisar('La conexión con AniList venció. Vuelve a conectarla en Cuentas.');
  }
}

const enCola = new Map<string, ReturnType<typeof setTimeout>>();
export function sincronizar(): void {
  escucharCambios((e) => {
    if (!sesion.value || !e.clave.startsWith('a:')) return;
    clearTimeout(enCola.get(e.clave));
    // Varios toques seguidos en "+1" se mandan como un solo cambio.
    enCola.set(e.clave, setTimeout(() => void enviar(e.clave), 1200));
  });
}
async function enviar(clave: string): Promise<void> {
  const e = lista.value[clave];
  if (!e || !sesion.value) return;
  try {
    await anilist(
      'mutation($m:Int,$s:MediaListStatus,$p:Int,$r:Int){SaveMediaListEntry(mediaId:$m,status:$s,progress:$p,scoreRaw:$r){id}}',
      { m: Number(clave.slice(2)), s: A_ANILIST[e.estado], p: e.progreso, ...(e.nota ? { r: e.nota * 10 } : {}) },
      sesion.value.token,
    );
  } catch (x) {
    avisar(`"${e.t}" se guardó aquí, pero no en AniList: ${(x as Error).message}`);
  }
}

// ------------------------------------------------------------ MyAnimeList

const DE_MAL: Record<string, EstadoLista> = {
  Watching: 'viendo', 'Plan to Watch': 'pendiente', Completed: 'completado', 'On-Hold': 'pausado', Dropped: 'abandonado',
  1: 'viendo', 6: 'pendiente', 2: 'completado', 3: 'pausado', 4: 'abandonado',
};
const A_MAL: Record<EstadoLista, string> = {
  viendo: 'Watching', pendiente: 'Plan to Watch', completado: 'Completed', pausado: 'On-Hold', abandonado: 'Dropped',
};

/** Traduce números de MyAnimeList a títulos de AniList. */
async function porMal(ids: number[]): Promise<Map<number, any>> {
  const m = new Map<number, any>();
  for (const t of titulos.value.values()) if (t.k === 'a' && t.mal) m.set(t.mal, t);
  const faltan = ids.filter((i) => !m.has(i));
  for (let i = 0; i < faltan.length; i += 50) {
    const r = await anilist('query($i:[Int]){Page(perPage:50){media(idMal_in:$i,type:ANIME){id idMal episodes title{romaji english} coverImage{large}}}}', {
      i: faltan.slice(i, i + 50),
    });
    for (const x of r.Page.media) m.set(x.idMal, { id: x.id, mal: x.idMal, eps: x.episodes, t: x.title.english || x.title.romaji, img: x.coverImage.large });
    if (i + 50 < faltan.length) await new Promise((s) => setTimeout(s, 2200));
  }
  return m;
}

export async function importarMal(archivo: File): Promise<string> {
  const flujo = archivo.name.endsWith('.gz') ? archivo.stream().pipeThrough(new DecompressionStream('gzip')) : archivo.stream();
  const doc = new DOMParser().parseFromString(await new Response(flujo).text(), 'text/xml');
  const nodos = [...doc.querySelectorAll('myanimelist > anime')];
  if (!nodos.length) throw new Error('Ese archivo no es una lista de anime exportada de MyAnimeList.');
  const campo = (n: Element, c: string) => n.querySelector(c)?.textContent?.trim() ?? '';
  const mapa = await porMal(nodos.map((n) => Number(campo(n, 'series_animedb_id'))));
  const nuevas: Entrada[] = [];
  let perdidas = 0;
  for (const n of nodos) {
    const t = mapa.get(Number(campo(n, 'series_animedb_id')));
    if (!t) {
      perdidas++;
      continue;
    }
    nuevas.push({
      clave: `a:${t.id}`, estado: DE_MAL[campo(n, 'my_status')] ?? 'pendiente', progreso: Number(campo(n, 'my_watched_episodes')) || 0,
      nota: Number(campo(n, 'my_score')) || 0, cambio: ahora(), t: t.t, img: t.img, eps: t.eps, mal: t.mal,
    });
  }
  return resumen(mezclar(nuevas), perdidas ? ` ${perdidas} no se encontraron.` : '');
}

export function exportarMal(): void {
  const l = Object.values(lista.value).filter((e) => e.clave.startsWith('a:'));
  const con = l.filter((e) => e.mal);
  if (!con.length) return avisar('Todavía no tienes anime en tu lista.');
  const x = (s: string) => s.replace(/]]>/g, ']]&gt;');
  descargar(
    'lista-myanimelist.xml',
    `<?xml version="1.0" encoding="UTF-8"?>\n<myanimelist>\n<myinfo><user_export_type>1</user_export_type></myinfo>\n${con
      .map(
        (e) =>
          `<anime><series_animedb_id>${e.mal}</series_animedb_id><series_title><![CDATA[${x(e.t)}]]></series_title><my_watched_episodes>${e.progreso}</my_watched_episodes><my_score>${e.nota}</my_score><my_status>${A_MAL[e.estado]}</my_status><update_on_import>1</update_on_import></anime>`,
      )
      .join('\n')}\n</myanimelist>\n`,
    'text/xml',
  );
  avisar(`Archivo con ${con.length} títulos listo. Súbelo en myanimelist.net/import.php, opción "MyAnimeList Import".`);
}

// ------------------------------------------------------------ Kitsu

const DE_KITSU: Record<string, EstadoLista> = {
  current: 'viendo', planned: 'pendiente', completed: 'completado', on_hold: 'pausado', dropped: 'abandonado',
};
export async function importarKitsu(usuario: string): Promise<string> {
  const K = 'https://kitsu.io/api/edge';
  let u = (await pedir(`${K}/users?filter[slug]=${encodeURIComponent(usuario.toLowerCase())}&fields[users]=name`)).data[0];
  u ??= (await pedir(`${K}/users?filter[name]=${encodeURIComponent(usuario)}&fields[users]=name`)).data[0];
  if (!u) throw new Error(`Kitsu no tiene un usuario "${usuario}".`);
  const nuevas: Entrada[] = [];
  const kit = new Map([...titulos.value.values()].filter((t) => t.kit).map((t) => [t.kit!, t]));
  let perdidas = 0;
  for (let desde = 0; ; desde += 200) {
    const r = await pedir(
      `${K}/library-entries?filter[userId]=${u.id}&filter[kind]=anime&page[limit]=200&page[offset]=${desde}&include=anime.mappings` +
        '&fields[anime]=canonicalTitle,posterImage,episodeCount,mappings&fields[mappings]=externalSite,externalId',
    );
    const inc = new Map<string, any>((r.included ?? []).map((x: any) => [`${x.type}:${x.id}`, x]));
    for (const e of r.data) {
      const id = e.relationships.anime?.data?.id;
      const a = inc.get(`anime:${id}`);
      if (!a) continue;
      const m = (a.relationships?.mappings?.data ?? []).map((x: any) => inc.get(`mappings:${x.id}`)?.attributes).filter(Boolean);
      const al = kit.get(Number(id))?.id ?? Number(m.find((x: any) => x.externalSite === 'anilist/anime')?.externalId);
      if (!al) {
        perdidas++;
        continue;
      }
      nuevas.push({
        clave: `a:${al}`, estado: DE_KITSU[e.attributes.status] ?? 'pendiente', progreso: e.attributes.progress ?? 0,
        nota: e.attributes.ratingTwenty ? Math.round(e.attributes.ratingTwenty / 2) : 0, cambio: ahora(),
        t: a.attributes.canonicalTitle, img: a.attributes.posterImage?.small ?? '', eps: a.attributes.episodeCount,
        mal: Number(m.find((x: any) => x.externalSite === 'myanimelist/anime')?.externalId) || undefined,
      });
    }
    if (r.data.length < 200) break;
  }
  return resumen(mezclar(nuevas), perdidas ? ` ${perdidas} no se encontraron.` : '');
}

// ------------------------------------------------------------ MyDramaList

const DE_MDL: Record<string, EstadoLista> = {
  watching: 'viendo', plan_to_watch: 'pendiente', completed: 'completado', on_hold: 'pausado', dropped: 'abandonado',
};
export async function importarMdl(usuario: string): Promise<string> {
  const r = await pedir(`${MDL}/v2/users/${encodeURIComponent(usuario)}/dramalist`, {}, 40000).catch((e) => {
    throw new Error(e.estado === 404 ? `MyDramaList no tiene una lista pública de "${usuario}".` : 'MyDramaList no respondió. Prueba en unos minutos.');
  });
  const nuevas: Entrada[] = [];
  let otras = 0;
  for (const [nombre, l] of Object.entries<any>(r.data?.lists ?? {})) {
    const estado = DE_MDL[nombre.toLowerCase().replace(/[\s-]+/g, '_')];
    if (!estado) continue;
    for (const i of l.items) {
      if (!(i.country in PAIS_MDL) || i.type !== 'Drama') {
        otras++;
        continue;
      }
      const id = Number.parseInt(i.slug, 10);
      nuevas.push({
        clave: `d:${id}`, estado, progreso: i.episodes_seen ?? 0, nota: Math.round(i.score ?? 0), cambio: ahora(), t: i.title,
        img: titulos.value.get(`d:${id}`)?.img ?? '', eps: i.episodes_total || null, slug: i.slug,
      });
    }
  }
  return resumen(mezclar(nuevas), otras ? ` Se saltaron ${otras} que no son C-dramas.` : '');
}

// ------------------------------------------------------------ copia de seguridad

export const guardarCopia = () =>
  descargar(`lo-veo-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ app: 'lo-veo', lista: lista.value }, null, 1), 'application/json');

export async function restaurarCopia(archivo: File): Promise<string> {
  let d: { app?: string; lista?: Record<string, Entrada> };
  try {
    d = JSON.parse(await archivo.text());
  } catch {
    throw new Error('Ese archivo no es una copia de ¿Lo veo?');
  }
  if (d?.app !== 'lo-veo' || !d.lista) throw new Error('Ese archivo no es una copia de ¿Lo veo?');
  const buenas = Object.values(d.lista).filter((e) => /^[ad]:\d+$/.test(e?.clave) && typeof e.t === 'string');
  return resumen(mezclar(buenas));
}
