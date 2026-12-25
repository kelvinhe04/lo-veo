import { useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { MDL, anilist, pedir, refrescarDrama, refrescarMal, agregar } from '../datos';
import { CAMPOS, deAnilist } from '../comun';
import { avisar, claveDe, enlace, enlaceTitulo, historial, ruta, segundo, titulos } from '../estado';
import { ESTADOS, anotar, descargarCalendario, lista, pedirPermiso, permiso, quitar, sinVer } from '../lista';
import { nota, tier, votos } from '../puntaje';
import {
  PAISES, corto, cuenta, cuentaAtras, dec, dia, diaCorto, duracionTotal, enlaceSeguro, episodios, fechaTexto, finEstimado, genero, hora, nf, nombreEp, plano, ritmo,
} from '../texto';
import type { EstadoLista, Fuente, Titulo } from '../tipos';
import { Icono } from './piezas';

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

/** Respuesta corta a la pregunta de la página, con sus razones. */
export function veredicto(t: Titulo): { si: string; porque: string } {
  const g = tier(t);
  const razones: string[] = [];
  if (t.est === 'proximo') return { si: 'Todavía no se puede', porque: t.ini ? `Se estrena ${t.ini.length === 10 ? `el ${fechaTexto(t.ini)}` : `en ${fechaTexto(t.ini)}`}.` : 'Está anunciado, pero no tiene fecha.' };
  const si = { S: 'Sí, de lo mejor que hay', A: 'Sí', B: 'Probablemente sí', C: 'Solo si te gusta el género', D: 'Hay mejores opciones', '-': 'Aún no se sabe' }[g];
  razones.push(g === '-' ? 'Tiene muy pocos votos para darle una nota' : `${cuenta(votos(t), 'persona le da', 'personas le dan')} un ${dec(nota(t)!)}`);
  if (t.drop != null && g !== '-') razones.push(t.drop < 4 ? 'casi nadie lo deja a medias' : t.drop > 12 ? `el ${dec(t.drop, 0)} % lo dejó a medias` : '');
  const total = duracionTotal(t);
  let segunda = '';
  if (t.est === 'completo') segunda = t.fmt === 'Película' ? (t.dur ? ` Es una película de ${t.dur} minutos.` : '') : t.eps ? ` Ya está completo: ${episodios(t)}${total ? `, unas ${total}` : ''}.` : ' Ya está completo.';
  else if (t.est === 'emision') {
    const fin = finEstimado(t);
    segunda = t.eps && t.emi != null ? ` Van ${t.emi} de ${t.eps} episodios${fin ? `; si no te gusta esperar, termina el ${diaCorto(fin)}` : ''}.` : ' Sigue en emisión.';
  }
  return { si, porque: `${razones.filter(Boolean).join(' y ')}.${segunda}` };
}

export function Ficha() {
  const r = ruta.value;
  const ref = useRef<HTMLDialogElement>(null);
  const extra = useSignal<Extra>(NADA);
  const estado = useSignal<'cargando' | 'listo' | 'error'>('cargando');
  const abierto = r.abierto;
  const clave = `${r.cat === 'anime' ? 'a' : 'd'}:${abierto}`;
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
      } else if (slug) await extraDrama(abierto, slug, poner);
      else throw new Error('sin ficha');
    };
    pedirTodo().then(() => vivo && (estado.value = 'listo'), () => vivo && (estado.value = 'error'));
    // Mientras la ficha está abierta sus votos se releen más seguido.
    const reloj = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (r.cat === 'anime') void extraAnime({ id: abierto }).then(poner).catch(() => {});
      else if (slug) void refrescarDrama(abierto, slug).catch(() => {});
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
          {t ? <Contenido t={t} x={extra.value} estado={estado.value} /> : <p class="espera">{estado.value === 'error' ? 'No se encontró este título. Prueba a buscarlo por su nombre.' : 'Buscando el título'}</p>}
        </div>
      )}
    </dialog>
  );
}

function Contenido({ t, x, estado }: { t: Titulo; x: Extra; estado: string }) {
  const v = veredicto(t);
  const g = tier(t);
  const meta = [t.fmt, t.org && PAISES[t.org], t.net, t.ini?.slice(0, 4)].filter(Boolean).join(', ');
  return (
    <>
      <header class="cabeza">
        <img src={t.img} alt="" width="150" height="213" />
        <div>
          <h2>{t.t}</h2>
          {t.t2 && <p class="otro-nombre">{t.t2}</p>}
          <p class="meta">{meta}</p>
          <p class="generos">{t.gen.map((n) => <span key={n}>{genero(n)}</span>)}</p>
        </div>
      </header>

      <section class="veredicto">
        <span class={`letra t${g === '-' ? 'n' : g}`} aria-label={g === '-' ? 'Sin tier' : `Tier ${g}`}>{g === '-' ? '?' : g}</span>
        <div>
          <p class="respuesta">{v.si}</p>
          <p>{v.porque}</p>
        </div>
      </section>

      <Emision t={t} />
      <Progreso t={t} />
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
      <section>
        <h3>Seguir buscando opiniones</h3>
        <p class="enlaces">{foros(t).map((o) => <Fuera key={o.n} {...o} />)}</p>
      </section>
      {x.ver.length > 0 && (
        <section>
          <h3>{t.k === 'a' ? 'Dónde verlo' : 'Buscarlo para ver'}</h3>
          <p class="enlaces">{x.ver.map((o) => <Fuera key={o.n + o.u} {...o} />)}</p>
        </section>
      )}
      {x.sinopsis && (
        <section>
          <h3>De qué trata</h3>
          <p class="sinopsis" lang="en">{x.sinopsis}</p>
          {x.actores?.length ? <p>Con {x.actores.join(', ')}.</p> : null}
        </section>
      )}
      {estado === 'cargando' && <p class="espera">Trayendo opiniones y sinopsis</p>}
      {estado === 'error' && <p class="espera">La fuente no respondió, así que faltan las opiniones y la sinopsis. Lo demás es lo último que se recolectó.</p>}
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
  return t.k === 'a'
    ? [
        { n: 'AniList', u: `https://anilist.co/anime/${t.id}/social` },
        ...(t.mal ? [{ n: 'MyAnimeList', u: `https://myanimelist.net/anime/${t.mal}` }] : []),
        ...(t.kit ? [{ n: 'Kitsu', u: `https://kitsu.app/anime/${t.kit}` }] : []),
        { n: 'Reddit', u: `https://www.reddit.com/r/anime/search/?q=${q}&restrict_sr=1` },
      ]
    : [
        { n: 'MyDramaList', u: `https://mydramalist.com/${t.slug}` },
        { n: 'Reddit', u: `https://www.reddit.com/r/CDrama/search/?q=${q}&restrict_sr=1` },
        { n: 'Douban', u: `https://search.douban.com/movie/subject_search?search_text=${encodeURIComponent(t.t2 ?? t.t)}` },
        ...(t.bgm ? [{ n: 'Bangumi', u: `https://bgm.tv/subject/${t.bgm}` }] : []),
        ...(t.imdb ? [{ n: 'IMDb', u: `https://www.imdb.com/title/${t.imdb}/` }] : []),
      ];
}

/** Completo o en emisión, cuánto falta para lo que sigue y cada cuánto sale. */
function Emision({ t }: { t: Titulo }) {
  const s = segundo.value;
  const fin = finEstimado(t);
  const futuro = t.prox && t.prox.at > s;
  const calendario = () => descargarCalendario([t], t.t.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()) || avisar('No hay fechas para agregar.');
  return (
    <section class={`emision ${t.est}`}>
      {t.est === 'completo' ? (
        <>
          <h3><Icono n="listo" />Completo</h3>
          <p>
            {[t.fmt === 'Película' ? null : episodios(t), t.dur ? `${t.dur} min${t.fmt === 'Película' ? '' : ' cada uno'}` : null].filter(Boolean).join(', ')}
            {t.fin ? `. ${t.fmt === 'Película' ? 'Salió' : 'Terminó'} ${t.fin.length === 10 ? 'el' : 'en'} ${fechaTexto(t.fin)}.` : '.'}
          </p>
        </>
      ) : (
        <>
          <h3>{t.est === 'proximo' ? 'Por estrenar' : t.est === 'pausa' ? 'En pausa' : t.est === 'cancelado' ? 'Cancelado' : 'En emisión'}</h3>
          {futuro ? (
            <>
              <p class="reloj" role="timer">{t.prox!.aprox ? diaCorto(t.prox!.at) : cuentaAtras(t.prox!.at, s)}</p>
              <p>
                {t.est === 'proximo' ? 'Se estrena' : `${t.prox!.hasta ? 'Para los episodios' : 'Para el episodio'} ${nombreEp(t.prox!)}${t.eps ? ` de ${t.eps}` : ''}:`} {dia(t.prox!.at)}
                {t.prox!.aprox ? ', hora sin confirmar.' : `, ${hora(t.prox!.at)}`}
              </p>
            </>
          ) : (
            <p>{t.est === 'proximo' ? (t.ini ? `Se espera para ${fechaTexto(t.ini)}.` : 'No tiene fecha todavía.') : 'El próximo episodio no tiene fecha anunciada.'}</p>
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
  return (
    <section class="progreso">
      <h3>Mi progreso</h3>
      <div class="segmentos" role="group" aria-label="Estado en mi lista">
        {(Object.keys(ESTADOS) as EstadoLista[]).map((k) => (
          <button key={k} aria-pressed={e?.estado === k} onClick={() => anotar(t, { estado: k })}>{ESTADOS[k]}</button>
        ))}
      </div>
      {e && (
        <>
          <div class="controles">
            <label>
              Episodio
              <span class="numero">
                <button class="redondo" aria-label="Quitar un episodio" disabled={!e.progreso} onClick={() => anotar(t, { progreso: e.progreso - 1 })}><Icono n="menos" /></button>
                <input type="number" min="0" max={total ?? undefined} value={e.progreso} onChange={(x) => anotar(t, { progreso: Number(x.currentTarget.value) })} />
                <button class="redondo lleno" aria-label="Sumar un episodio" disabled={!!total && e.progreso >= total} onClick={() => anotar(t, { progreso: e.progreso + 1 })}><Icono n="mas" /></button>
                <span>de {total ?? '?'}</span>
              </span>
            </label>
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

const NOMBRES: Record<Fuente, string> = { al: 'AniList', kit: 'Kitsu', mal: 'MyAnimeList', mdl: 'MyDramaList', bgm: 'Bangumi', tvm: 'TVmaze' };
function Calificaciones({ t, x }: { t: Titulo; x: Extra }) {
  const fuentes = (Object.keys(NOMBRES) as Fuente[]).filter((f) => t.src[f]);
  if (!fuentes.length) return null;
  const h = historial.value[t.k === 'a' ? 'anime' : 'drama'][t.id] ?? [];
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
                <td class="valor">{dec(n, f === 'al' || f === 'mdl' || f === 'bgm' ? 1 : 2)}</td>
                <td class="cuantos">{v ? cuenta(v, 'voto', 'votos') : 'Votos sin publicar'}</td>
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
