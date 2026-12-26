import { signal, useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { MDL, agregar, anilist, cargar, detalle, fichaCine, imdbDe, pedir, refrescarDrama, refrescarMal } from '../datos';
import { CAMPOS, deAnilist } from '../comun';
import { porId, porK } from '../categorias';
import { PAISES_VER, avisar, claveDe, completoAqui, donde, enlace, entero, guardarLocal, enlaceTitulo, historial, leerLocal, pais, ruta, segundo, seVeAqui, titulos } from '../estado';
import { ESTADOS, anotar, descargarCalendario, lista, pedirPermiso, permiso, quitar, sinVer } from '../lista';
import { nota, tier } from '../puntaje';
import {
  corto, cuenta, cuentaAtras, dec, dia, diaCorto, enlaceSeguro, episodios, fechaTexto, finEstimado, genero, hora, minutos, nf, nombreEp, nombrePais, plano, ritmo,
} from '../texto';
import type { Aqui, Categoria, EstadoLista, Fuente, Titulo } from '../tipos';
import { veredicto } from '../veredicto';
import { COMO_ES, ElegirPais } from './gratis';
import { Icono } from './piezas';

/** Clave del título que debe empezar con el video puesto al abrirse. */
export const verAlAbrir = signal<string | null>(null);

interface Extra {
  sinopsis: string;
  ver: { n: string; u: string }[];
  hilos: { t: string; u: string; n: string }[];
  resenas: { t: string; u: string; n: string }[];
  parecidos: Titulo[];
  /** Cuánta gente puso cada nota del 1 al 10. */
  reparto?: number[];
  /** Nota de cada episodio. */
  porEp?: [number, number][];
  actores?: string[];
  /** Dirección, premios y otros datos sueltos. */
  datos?: string[];
  /** Idioma de la sinopsis. */
  idioma?: string;
}
const NADA: Extra = { sinopsis: '', ver: [], hilos: [], resenas: [], parecidos: [] };

async function extraAnime(t: { id: number }): Promise<Extra> {
  const r = await anilist(
    `query($i:Int){Media(id:$i){${CAMPOS} description(asHtml:false) externalLinks{site url type}
      recommendations(perPage:8,sort:RATING_DESC){nodes{mediaRecommendation{${CAMPOS} type isAdult}}}
      reviews(perPage:3,sort:RATING_DESC){nodes{summary score siteUrl user{name}}}}
      Page(perPage:4){threads(mediaCategoryId:$i,sort:REPLIED_AT_DESC){title replyCount siteUrl}}}`,
    { i: t.id },
  );
  const m = r.Media;
  const parecidos: Titulo[] = m.recommendations.nodes
    .map((n: any) => n.mediaRecommendation)
    .filter((x: any) => x && x.type === 'ANIME' && !x.isAdult)
    .map((x: any) => deAnilist(x, titulos.value.get(`a:${x.id}`)));
  agregar([deAnilist(m, titulos.value.get(`a:${m.id}`)), ...parecidos]);
  const porNota = new Map<number, number>(m.stats.scoreDistribution.map((x: any) => [x.score / 10, x.amount]));
  return {
    sinopsis: plano(m.description),
    ver: m.externalLinks.filter((l: any) => l.type === 'STREAMING').map((l: any) => ({ n: l.site, u: l.url })),
    hilos: r.Page.threads.map((h: any) => ({ t: h.title.trim(), u: h.siteUrl, n: cuenta(h.replyCount ?? 0, 'respuesta', 'respuestas') })),
    resenas: m.reviews.nodes.map((x: any) => ({ t: x.summary, u: x.siteUrl, n: `${x.score} de 100, por ${x.user?.name ?? 'alguien'}` })),
    parecidos,
    reparto: Array.from({ length: 10 }, (_, i) => porNota.get(i + 1) ?? 0),
  };
}

async function extraDrama(id: number, slug: string, poner: (p: Partial<Extra>) => void): Promise<void> {
  const f = await refrescarDrama(id, slug);
  const q = encodeURIComponent(f.title);
  poner({
    sinopsis: plano((f.synopsis ?? '').replace(/\n/g, '<br>')),
    actores: (f.cast ?? []).slice(0, 5).map((c: any) => c.name),
    ver: [
      { n: 'Viki', u: `https://www.viki.com/search?q=${q}` },
      { n: 'iQIYI', u: `https://www.iq.com/search?query=${q}` },
      { n: 'WeTV', u: `https://wetv.vip/en/search/${q}` },
      { n: 'YouTube', u: `https://www.youtube.com/results?search_query=${q}+chinese+drama+sub` },
    ],
  });
  await cargar('drama');
  poner({ parecidos: similares(titulos.value.get(`d:${id}`)) });
  await Promise.allSettled([
    pedir(`${MDL}/v2/dramas/${slug}/episodes`).then((r) =>
      poner({ porEp: (r.data?.episodes ?? []).filter((e: any) => e.votes >= 5).map((e: any) => [e.number, e.rating]) }),
    ),
    pedir(`${MDL}/v2/dramas/${slug}/reviews`).then((r) =>
      poner({
        resenas: (r.data?.reviews ?? [])
          .filter((x: any) => x.headline)
          .slice(0, 4)
          .map((x: any) => ({
            t: x.headline,
            u: x.reviewer?.link ? `https://mydramalist.com/${slug}/reviews` : `https://mydramalist.com/${slug}`,
            n: `${cuenta(x.helpful ?? 0, 'persona la encontró', 'personas la encontraron')} útil, por ${x.reviewer?.name ?? 'alguien'}`,
          })),
      }),
    ),
  ]);
}

async function extraCine(cat: Categoria, id: number, poner: (p: Partial<Extra>) => void): Promise<void> {
  // Quien entra por un enlace directo llega antes que la lista.
  await cargar(cat);
  const clave = claveDe({ k: porId[cat].k, id });
  const propio = titulos.value.get(clave);
  const d = propio && (await detalle(propio));
  if (d?.s) poner({ sinopsis: d.s, idioma: 'es', actores: d.a, parecidos: similares(propio) });
  const m = await fichaCine(cat, id).catch((e) => {
    // Con la sinopsis guardada alcanza; sin ella ni el título no hay nada que enseñar.
    if (!d) throw e;
  });
  if (!m) return;
  const t = titulos.value.get(clave);
  const tra = m.trailers?.[0]?.source;
  if (t && !t.tra && /^[\w-]{11}$/.test(tra ?? '')) agregar([{ ...t, tra }]);
  const lista = (x: unknown) => (Array.isArray(x) ? x : x ? [String(x)] : []).slice(0, 3).join(', ');
  poner({
    ...(d?.s ? {} : { sinopsis: m.description ?? '', idioma: 'en', actores: m.cast?.slice(0, 5), parecidos: similares(t) }),
    datos: [lista(m.director) && `Dirección: ${lista(m.director)}.`].filter(Boolean) as string[],
  });
}

/** Títulos de la misma categoría que comparten géneros, época y buena nota. */
function similares(t: Titulo | undefined): Titulo[] {
  if (!t?.gen.length) return [];
  const anio = Number(t.ini?.slice(0, 4));
  const mios = new Set(t.gen);
  return [...titulos.value.values()]
    .filter((x) => x.k === t.k && x.id !== t.id && x.est !== 'proximo')
    .map((x) => {
      const comunes = x.gen.filter((g) => mios.has(g)).length;
      const parecido = comunes / (mios.size + x.gen.length - comunes || 1);
      return [x, parecido * 3 + (nota(x) ?? 0) / 4 + (x.org === t.org ? 0.3 : 0) - Math.min(1, Math.abs(Number(x.ini?.slice(0, 4)) - anio) / 40)] as const;
    })
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([x]) => x);
}

export function Ficha() {
  const r = ruta.value;
  const ref = useRef<HTMLDialogElement>(null);
  const extra = useSignal<Extra>(NADA);
  const estado = useSignal<'cargando' | 'listo' | 'error'>('cargando');
  const abierto = r.abierto;
  const clave = `${porId[r.cat].k}:${abierto}`;
  const t = titulos.value.get(clave);
  const slug = t?.slug ?? lista.value[clave]?.slug ?? r.slug;

  useEffect(() => {
    const d = ref.current!;
    if (abierto && !d.open) d.showModal();
    if (!abierto && d.open) d.close();
    d.scrollTop = 0;
  }, [abierto, r.cat]);

  useEffect(() => {
    if (!abierto) return;
    let vivo = true;
    extra.value = NADA;
    estado.value = 'cargando';
    const poner = (p: Partial<Extra>) => vivo && (extra.value = { ...extra.value, ...p });
    const pedirTodo = async () => {
      if (r.cat === 'anime') {
        poner(await extraAnime({ id: abierto }));
        const x = titulos.value.get(clave);
        if (x) void refrescarMal(x);
      } else if (r.cat !== 'drama') await extraCine(r.cat, abierto, poner);
      else if (slug) await extraDrama(abierto, slug, poner);
      else throw new Error('sin ficha');
    };
    pedirTodo().then(() => vivo && (estado.value = 'listo'), () => vivo && (estado.value = 'error'));
    // Mientras la ficha está abierta sus votos se releen más seguido.
    const reloj = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (r.cat === 'anime') void extraAnime({ id: abierto }).then(poner).catch(() => {});
      else if (r.cat === 'drama' && slug) void refrescarDrama(abierto, slug).catch(() => {});
    }, 30000);
    return () => {
      vivo = false;
      clearInterval(reloj);
    };
  }, [clave, slug]);

  const cerrar = () => (location.hash = enlace(r.cat, r.vista));
  return (
    <dialog
      class="ficha"
      ref={ref}
      aria-label={t?.t ?? 'Ficha'}
      onCancel={(e) => {
        e.preventDefault();
        cerrar();
      }}
      onClick={(e) => e.target === ref.current && cerrar()}
    >
      {abierto && (
        <div class="hoja">
          <button class="redondo cerrar" aria-label="Cerrar" onClick={cerrar}>
            <Icono n="cerrar" />
          </button>
          {t ? <Contenido key={clave} t={t} x={extra.value} estado={estado.value} /> : <p class="espera">{estado.value === 'error' ? 'No se encontró este título. Prueba a buscarlo por su nombre.' : 'Buscando el título'}</p>}
        </div>
      )}
    </dialog>
  );
}

function Contenido({ t, x, estado }: { t: Titulo; x: Extra; estado: string }) {
  const clave = claveDe(t);
  const v = veredicto(t);
  const g = tier(t);
  const video = useSignal<Video | null>(null);
  const meta = [t.fmt, t.org && nombrePais(t.org), t.net, t.ini?.slice(0, 4), t.k === 'p' && t.dur ? minutos(t.dur) : null].filter(Boolean).join(', ');
  const aqui = seVeAqui(clave);
  useEffect(() => {
    if (verAlAbrir.value !== clave) return;
    verAlAbrir.value = null;
    if (aqui[0]) video.value = videoDe(aqui[0], t);
  }, []);
  return (
    <>
      <header class={`escena${video.value ? ' viendo' : ''}`}>
        {video.value ? (
          <div class="pantalla">
            {video.value.directo ? <Pelicula key={video.value.u} v={video.value} clave={clave} /> : <iframe
              key={video.value.u} src={video.value.u} title={`${t.t}: ${video.value.n}`} allowFullScreen referrerpolicy="strict-origin-when-cross-origin"
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            />}
          </div>
        ) : (
          <img class="telon" src={t.fondo ?? t.img} alt="" />
        )}
        <div class="cabeza">
          <img src={t.img} alt="" width="150" height="213" />
          <div>
            <h2>{t.t}</h2>
            {t.t2 && <p class="otro-nombre">{t.t2}</p>}
            <p class="meta">{meta}</p>
            <p class="generos">{t.gen.map(genero).join(', ')}</p>
          </div>
        </div>
      </header>

      <section class="veredicto">
        <span class={`letra t${g === '-' ? 'n' : g}`} aria-label={g === '-' ? 'Sin tier' : `Tier ${g}`}>{g === '-' ? '?' : g}</span>
        <div>
          <p class="respuesta">{v.si}</p>
          <p>{v.porque}</p>
        </div>
      </section>

      <div class="columnas">
        <div class="principal">
          <DondeVer t={t} x={x} video={video} />
          {x.sinopsis && (
            <section>
              <h3>De qué trata</h3>
              <p class="sinopsis" lang={x.idioma ?? 'en'}>{x.sinopsis}</p>
              {x.actores?.length ? <p>Con {x.actores.join(', ')}.</p> : null}
              {x.datos?.map((d) => <p key={d}>{d}</p>)}
            </section>
          )}
          {estado === 'cargando' && <p class="espera">Trayendo {t.k === 'a' || t.k === 'd' ? 'opiniones y sinopsis' : 'tráiler y sinopsis'}</p>}
          {estado === 'error' && <p class="espera">La fuente no respondió, así que faltan la sinopsis y las opiniones. Lo demás es lo último que se recolectó.</p>}
          <Calificaciones t={t} x={x} />
          {(x.hilos.length > 0 || x.resenas.length > 0) && (
            <section>
              <h3>Qué dice la gente</h3>
              <ul class="opiniones">
                {x.resenas.map((o) => <Opinion key={o.t} {...o} />)}
                {x.hilos.map((o) => <Opinion key={o.u} {...o} />)}
              </ul>
            </section>
          )}
        </div>
        <aside>
          <Progreso t={t} />
          <Emision t={t} />
          <section>
            <h3>Buscar más opiniones</h3>
            <p class="enlaces">{foros(t).map((o) => <Fuera key={o.n} {...o} />)}</p>
          </section>
        </aside>
      </div>
      {x.parecidos.length > 0 && (
        <section>
          <h3>Si te gustó, sigue con</h3>
          <ul class="parecidos">
            {x.parecidos.map((p) => (
              <li key={p.id}>
                <a href={enlaceTitulo(p)}>
                  <img src={p.img} alt="" loading="lazy" width="92" height="131" />
                  {p.t}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

// ------------------------------------------------------------ dónde ver

interface Video {
  u: string;
  /** Qué es, en el botón. */
  n: string;
  detalle: string;
  /** Es un archivo de video y no el reproductor de otra página. */
  directo?: boolean;
}
const YT = 'https://www.youtube-nocookie.com/embed/';
const IDIOMA: Record<string, string> = { es: 'español', en: 'inglés' };
function videoDe(a: Aqui, t: Titulo): Video {
  if (a.ia) return { u: `https://archive.org/download/${a.ia}/${(a.v ?? '').split('/').map(encodeURIComponent).join('/')}`, n: 'Película completa', detalle: 'Internet Archive, sin anuncios. Es de dominio público en Estados Unidos.', directo: true };
  const hay = t.est === 'emision' ? (t.emi ?? t.eps) : t.eps;
  const cuantos = !a.n || !hay ? 'Lista de episodios' : !entero(a, t) ? `${a.n} de ${hay} episodios` : t.k === 'a' && a.n > hay * 1.4 ? 'Todos los episodios, con otras temporadas' : 'Todos los episodios';
  const idioma = a.i ? (a.d ? `, doblaje en ${IDIOMA[a.i]}` : `, subtítulos en ${IDIOMA[a.i]}`) : '';
  return { u: `${YT}videoseries?list=${a.l}&autoplay=1&hl=es&cc_load_policy=1&rel=0`, n: cuantos, detalle: `Canal oficial ${a.c} en YouTube${idioma}. Puede traer anuncios.` };
}

/** El archivo de una película, que sigue donde la persona la dejó. */
function Pelicula({ v, clave }: { v: Video; clave: string }) {
  const fallo = useSignal(false);
  const espera = useSignal<'abriendo' | 'lento' | 'listo'>('abriendo');
  useEffect(() => {
    const r = setTimeout(() => espera.value === 'abriendo' && (espera.value = 'lento'), 7000);
    return () => clearTimeout(r);
  }, []);
  const guardado = useRef(0);
  const anotarMinuto = (e: HTMLVideoElement, ya = false) => {
    if (!ya && Math.abs(e.currentTime - guardado.current) < 10) return;
    guardado.current = e.currentTime;
    const { [clave]: _, ...otros } = leerLocal<Record<string, number>>('minutos', {});
    // Al llegar a los créditos ya no hay nada que retomar.
    guardarLocal('minutos', e.currentTime > e.duration * 0.96 ? otros : { ...otros, [clave]: Math.floor(e.currentTime) });
  };
  if (fallo.value)
    return (
      <p class="sin-video">
        Internet Archive no entregó el video. Prueba en un rato o ábrelo en <a href={v.u.split('/').slice(0, 5).join('/').replace('/download/', '/details/')} target="_blank" rel="noopener noreferrer">su página</a>.
      </p>
    );
  return (
    <>
      {espera.value === 'lento' && <p class="lento" role="status">Internet Archive va lento con esta película. Puede tardar un minuto en empezar.</p>}
      <video
        src={v.u} controls autoplay playsInline
        onLoadedMetadata={(e) => {
          const antes = leerLocal<Record<string, number>>('minutos', {})[clave] ?? 0;
          if (antes > 20) e.currentTarget.currentTime = antes - 3;
        }}
        onTimeUpdate={(e) => anotarMinuto(e.currentTarget)}
        onPause={(e) => anotarMinuto(e.currentTarget, true)}
        onLoadedData={() => (espera.value = 'listo')}
        onError={() => (fallo.value = true)}
      />
    </>
  );
}

function DondeVer({ t, x, video }: { t: Titulo; x: Extra; video: { value: Video | null } }) {
  const clave = claveDe(t);
  const videos = [
    ...seVeAqui(clave).map((a) => videoDe(a, t)),
    ...(t.tra ? [{ u: `${YT}${t.tra}?autoplay=1&hl=es&rel=0`, n: 'Tráiler', detalle: 'Desde YouTube.' }] : []),
  ];
  const d = donde.value[clave];
  const lugar = PAISES_VER[pais.value];
  const completos = completoAqui(clave);
  const poner = (v: Video) => {
    video.value = v;
    document.querySelector('.ficha')?.scrollTo({ top: 0, behavior: 'smooth' });
  };
  return (
    <section class="ver">
      <div class="ver-titulo">
        <h3>Dónde verlo</h3>
        <ElegirPais id="pais-ficha" />
      </div>
      {videos.length > 0 && (
        <ul class="videos">
          {videos.map((v) => (
            <li key={v.u}>
              <button aria-pressed={video.value?.u === v.u} onClick={() => poner(v)}>
                <Icono n="ver" />
                <span><b>{v.n}</b><span>{v.detalle}</span></span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {d?.g && (
        <ul class="gratis-en" aria-label={`Gratis en ${lugar}`}>
          {d.g.map(([n, u]) => (
            <li key={n}><Fuera n={`Gratis en ${n}`} u={u} /><span>{COMO_ES[n] ?? 'Con anuncios'}</span></li>
          ))}
        </ul>
      )}
      {t.sinDonde && !completos && !d && (
        <p>
          No tengo datos de dónde se ve este título en {lugar}.{' '}
          <Fuera n="Buscarlo en JustWatch" u={`https://www.justwatch.com/${pais.value.toLowerCase()}/${pais.value === 'US' ? 'search' : 'buscar'}?q=${encodeURIComponent(t.t)}`} />
        </p>
      )}
      {!completos && !d?.g && !(t.sinDonde && !d) && (
        <p>
          {t.est === 'proximo' ? 'Todavía no se estrena.' : `No encontré una forma gratis y con permiso de verlo en ${lugar}.`}
          {d?.s ? ` Con suscripción está en ${d.s.join(', ')}.` : ''}
        </p>
      )}
      {(completos || d?.g) && d?.s && <p>Con suscripción: {d.s.join(', ')}.</p>}
      {x.ver.length > 0 && (
        <details>
          <summary>{t.k === 'a' ? 'Páginas oficiales de este anime' : 'Buscarlo en servicios de dramas'}</summary>
          <p class="enlaces">{x.ver.map((o) => <Fuera key={o.n + o.u} {...o} />)}</p>
          {t.k === 'a' && <p class="ayuda">No todas funcionan en todos los países.</p>}
        </details>
      )}
    </section>
  );
}

const Fuera = ({ n, u }: { n: string; u: string }) =>
  enlaceSeguro(u) ? (
    <a class="fuera" href={u} target="_blank" rel="noopener noreferrer">
      {n}
      <Icono n="fuera" />
    </a>
  ) : null;
const Opinion = ({ t, u, n }: { t: string; u: string; n: string }) => (
  <li>
    <a href={enlaceSeguro(u)} target="_blank" rel="noopener noreferrer">{t}</a>
    <span>{n}</span>
  </li>
);

function foros(t: Titulo): { n: string; u: string }[] {
  const q = encodeURIComponent(t.t);
  if (t.k === 'a')
    return [
      { n: 'AniList', u: `https://anilist.co/anime/${t.id}/social` },
      ...(t.mal ? [{ n: 'MyAnimeList', u: `https://myanimelist.net/anime/${t.mal}` }] : []),
      ...(t.kit ? [{ n: 'Kitsu', u: `https://kitsu.app/anime/${t.kit}` }] : []),
      { n: 'Reddit', u: `https://www.reddit.com/r/anime/search/?q=${q}&restrict_sr=1` },
    ];
  if (t.k === 'd')
    return [
      { n: 'MyDramaList', u: `https://mydramalist.com/${t.slug}` },
      { n: 'Reddit', u: `https://www.reddit.com/r/CDrama/search/?q=${q}&restrict_sr=1` },
      { n: 'Douban', u: `https://search.douban.com/movie/subject_search?search_text=${encodeURIComponent(t.t2 ?? t.t)}` },
      ...(t.bgm ? [{ n: 'Bangumi', u: `https://bgm.tv/subject/${t.bgm}` }] : []),
      ...(t.imdb ? [{ n: 'IMDb', u: `https://www.imdb.com/title/${t.imdb}/` }] : []),
    ];
  const original = encodeURIComponent(t.t2 ?? t.t);
  return [
    { n: 'IMDb', u: `https://www.imdb.com/title/${imdbDe(t)}/reviews/` },
    { n: 'FilmAffinity', u: `https://www.filmaffinity.com/es/search.php?stext=${q}` },
    ...(t.k === 'p' ? [{ n: 'Letterboxd', u: `https://letterboxd.com/imdb/${imdbDe(t)}/` }] : []),
    { n: 'Reddit', u: `https://www.reddit.com/r/${t.k === 'p' ? 'movies' : 'television'}/search/?q=${original}&restrict_sr=1` },
  ];
}

/** Completo o en emisión, cuánto falta para lo que sigue y cada cuánto sale. */
function Emision({ t }: { t: Titulo }) {
  const s = segundo.value;
  const fin = finEstimado(t);
  const futuro = t.prox && t.prox.at > s;
  // Una película estrenada no tiene nada pendiente: su fecha y duración ya están arriba.
  if (t.k === 'p' && t.est === 'completo') return null;
  const calendario = () => descargarCalendario([t], t.t.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()) || avisar('No hay fechas para agregar.');
  return (
    <section class={`emision ${t.est}`}>
      {t.est === 'completo' ? (
        <>
          <h3><Icono n="listo" />Completo</h3>
          <p>
            {[t.fmt === 'Película' ? null : episodios(t), t.nt ? cuenta(t.nt, 'temporada', 'temporadas') : null, t.dur ? `${t.dur} min${t.fmt === 'Película' ? '' : ' cada uno'}` : null].filter(Boolean).join(', ')}
            {t.fin && t.k !== 's' ? `. ${t.fmt === 'Película' ? 'Salió' : 'Terminó'} ${t.fin.length === 10 ? 'el' : 'en'} ${fechaTexto(t.fin)}.` : '.'}
          </p>
        </>
      ) : (
        <>
          <h3>{t.est === 'proximo' ? 'Por estrenar' : t.est === 'pausa' ? (t.k === 's' ? 'Entre temporadas' : 'En pausa') : t.est === 'cancelado' ? 'Cancelado' : 'En emisión'}</h3>
          {futuro ? (
            <>
              <p class="reloj" role="timer">{t.prox!.aprox ? diaCorto(t.prox!.at) : cuentaAtras(t.prox!.at, s)}</p>
              <p>
                {t.est === 'proximo' ? 'Se estrena' : `${t.prox!.hasta ? 'Para los episodios' : 'Para el episodio'} ${nombreEp(t.prox!)}${t.eps && !t.prox!.temp ? ` de ${t.eps}` : ''}:`} {dia(t.prox!.at)}
                {t.k === 'p' ? '.' : t.prox!.aprox ? ', hora sin confirmar.' : `, ${hora(t.prox!.at)}`}
              </p>
            </>
          ) : (
            <p>{t.est === 'proximo' ? (t.ini ? `Se espera para ${fechaTexto(t.ini)}.` : 'No tiene fecha todavía.') : t.k === 's' ? `Van ${t.nt ? cuenta(t.nt, 'temporada', 'temporadas') : 'varias temporadas'}. La siguiente no tiene fecha anunciada.` : 'El próximo episodio no tiene fecha anunciada.'}</p>
          )}
          <p>
            {[ritmo(t), fin && t.prox && fin > t.prox.at ? `Terminaría el ${dia(fin)}` : null].filter(Boolean).map((x) => `${x}.`).join(' ')}
          </p>
        </>
      )}
      {t.eps && t.emi != null && t.est === 'emision' ? (
        <div class="barra" role="img" aria-label={`Han salido ${t.emi} de ${t.eps} episodios`}>
          <i style={{ width: `${(t.emi / t.eps) * 100}%` }} />
        </div>
      ) : null}
      {futuro && (
        <p class="acciones">
          <button class="boton suave" onClick={calendario}><Icono n="calendario" />Agregar a mi calendario</button>
          {permiso.value === 'default' && <button class="boton suave" onClick={pedirPermiso}><Icono n="campana" />Avisarme aquí</button>}
        </p>
      )}
    </section>
  );
}

function Progreso({ t }: { t: Titulo }) {
  const clave = claveDe(t);
  const e = lista.value[clave];
  const total = t.eps;
  const nuevos = e ? sinVer(e, t) : 0;
  const peli = t.k === 'p';
  const estados = (Object.keys(ESTADOS) as EstadoLista[]).filter((k) => !peli || k === 'pendiente' || k === 'completado');
  return (
    <section class="progreso">
      <h3>{peli ? 'Mi lista' : 'Mi progreso'}</h3>
      <div class="segmentos" role="group" aria-label="Estado en mi lista">
        {estados.map((k) => (
          <button key={k} aria-pressed={e?.estado === k} onClick={() => anotar(t, { estado: k })}>{peli && k === 'completado' ? 'Ya la vi' : ESTADOS[k]}</button>
        ))}
      </div>
      {e && (
        <>
          <div class="controles">
            {!peli && <label>
              Episodio
              <span class="numero">
                <button class="redondo" aria-label="Quitar un episodio" disabled={!e.progreso} onClick={() => anotar(t, { progreso: e.progreso - 1 })}><Icono n="menos" /></button>
                <input type="number" min="0" max={total ?? undefined} value={e.progreso} onChange={(x) => anotar(t, { progreso: Number(x.currentTarget.value) })} />
                <button class="redondo lleno" aria-label="Sumar un episodio" disabled={!!total && e.progreso >= total} onClick={() => anotar(t, { progreso: e.progreso + 1 })}><Icono n="mas" /></button>
                <span>de {total ?? '?'}</span>
              </span>
            </label>}
            <label>
              Mi nota
              <select value={e.nota} onChange={(x) => anotar(t, { nota: Number(x.currentTarget.value) })}>
                <option value={0}>Sin nota</option>
                {Array.from({ length: 10 }, (_, i) => 10 - i).map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          </div>
          <p class="acciones">
            {nuevos > 0 && (
              <button class="boton" onClick={() => anotar(t, { progreso: (t.est === 'completo' ? t.eps : t.emi)! })}>
                Marcar vistos los {nuevos} que faltan
              </button>
            )}
            <button class="enlace" onClick={() => quitar(clave)}>Quitar de mi lista</button>
          </p>
        </>
      )}
    </section>
  );
}

const NOMBRES: Record<Fuente, string> = { al: 'AniList', kit: 'Kitsu', mal: 'MyAnimeList', mdl: 'MyDramaList', bgm: 'Bangumi', imdb: 'IMDb', tmdb: 'TMDB', tvm: 'TVmaze', rt: 'Rotten Tomatoes' };
function Calificaciones({ t, x }: { t: Titulo; x: Extra }) {
  const fuentes = (Object.keys(NOMBRES) as Fuente[]).filter((f) => t.src[f]);
  if (!fuentes.length) return null;
  const h = historial.value[porK[t.k].id][t.id] ?? [];
  const max = Math.max(1, ...(x.reparto ?? []));
  return (
    <section class="calificaciones">
      <h3>Calificación en cada página</h3>
      <table>
        <tbody>
          {fuentes.map((f) => {
            const [n, v] = t.src[f]!;
            return (
              <tr key={f}>
                <th scope="row">{NOMBRES[f]}</th>
                <td class="medida"><span class="barra"><i style={{ width: `${n * 10}%` }} /></span></td>
                <td class="valor">{f === 'rt' ? `${Math.round(n * 10)} %` : dec(n, f === 'kit' || f === 'mal' ? 2 : 1)}</td>
                <td class="cuantos">{v ? cuenta(v, 'voto', 'votos') : f === 'rt' ? 'Críticas a favor' : 'Votos sin publicar'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {x.reparto && max > 5 && (
        <figure>
          <figcaption>Cuánta gente puso cada nota en AniList</figcaption>
          <div class="barras">
            {x.reparto.map((n, i) => (
              <span key={i} title={`${nf.format(n)} personas le dieron ${i + 1}`}>
                <em>{n > 0 ? corto(n) : ''}</em>
                <i style={{ '--v': n / max }} />
                <b>{i + 1}</b>
              </span>
            ))}
          </div>
        </figure>
      )}
      {x.porEp && x.porEp.length > 2 && <PorEpisodio l={x.porEp} />}
      {h.length > 1 ? <Evolucion h={h} /> : h.length === 1 ? <p class="ayuda">La evolución de la nota se guarda desde el {diaCorto(h[0][0] * 86400 + 43200)}. La gráfica aparece con el segundo día de datos.</p> : null}
    </section>
  );
}

function PorEpisodio({ l }: { l: [number, number][] }) {
  const min = Math.floor(Math.min(...l.map(([, n]) => n)) - 0.5);
  const max = Math.max(...l.map(([, n]) => n));
  const mejor = l.find(([, n]) => n === max)!;
  return (
    <figure>
      <figcaption>Nota de cada episodio en MyDramaList, el mejor es el {mejor[0]} con {dec(mejor[1])}</figcaption>
      <div class="barras muchas">
        {l.map(([ep, n]) => (
          <span key={ep} title={`Episodio ${ep}: ${dec(n)}`}>
            <i style={{ '--v': (n - min) / (max - min || 1) }} class={ep === mejor[0] ? 'mejor' : ''} />
            <b>{ep === 1 || ep % 5 === 0 ? ep : ''}</b>
          </span>
        ))}
      </div>
      <p class="ayuda">La base de la gráfica es {min}, para que se noten las diferencias.</p>
    </figure>
  );
}

function Evolucion({ h }: { h: [number, number, number][] }) {
  const n = h.map((x) => x[1] / 100);
  const lo = Math.min(...n) - 0.05;
  const hi = Math.max(...n) + 0.05;
  const x = (i: number) => 4 + (i / (h.length - 1)) * 392;
  const y = (v: number) => 76 - ((v - lo) / (hi - lo)) * 72;
  return (
    <figure>
      <figcaption>
        De {dec(n[0], 2)} a {dec(n.at(-1)!, 2)} desde el {diaCorto(h[0][0] * 86400 + 43200)}, con {nf.format(h.at(-1)![2] - h[0][2])} votos nuevos
      </figcaption>
      <svg class="linea" viewBox="0 0 400 80" preserveAspectRatio="none" aria-hidden="true">
        <polyline points={n.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
      </svg>
    </figure>
  );
}
