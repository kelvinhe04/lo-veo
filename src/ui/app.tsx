import { useSignal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import { agregar, buscarFuera, completas } from '../datos';
import { CATEGORIAS, porId, porK } from '../categorias';
import { carga, claveDe, cuentasAbiertas, enlace, enlaceTitulo, generado, mensaje, minuto, ruta, tema, titulos, type Tema, type Vista } from '../estado';
import { lista, sinVer } from '../lista';
import { nota, tier, votos } from '../puntaje';
import { cambiarPuntero, punteroPropio } from '../puntero';
import { COMO_ESTA, cuenta, dec, diaCorto, hora } from '../texto';
import type { Categoria, Titulo } from '../tipos';
import { Calendario } from './calendario';
import { Cartel } from './cartel';
import { Cuentas } from './cuentas';
import { Ficha } from './ficha';
import { Gratis } from './gratis';
import { MiLista } from './milista';
import { EnVivo, Icono, Vacio } from './piezas';
import { Tabla } from './tabla';
import { Filtros, Tiers } from './tiers';

export function App() {
  const { cat, vista } = ruta.value;
  return (
    <>
      <Cabecera />
      {vista === 'tiers' && <Cartel key={cat} />}
      <Pestanas />
      <main>
        {carga.value[cat] === 'cargando' ? (
          <Esqueleto />
        ) : carga.value[cat] === 'error' && vista !== 'lista' ? (
          <Vacio titulo="No se pudieron traer los datos">
            <p>La fuente no respondió. Revisa tu conexión y vuelve a cargar la página.</p>
            <button class="boton" onClick={() => location.reload()}>Volver a cargar</button>
          </Vacio>
        ) : (
          <>
            {(vista === 'tiers' || vista === 'tabla') && <Filtros />}
            {vista === 'tiers' && <Tiers key={cat} />}
            {vista === 'gratis' && <Gratis key={cat} />}
            {vista === 'tabla' && <Tabla key={cat} />}
            {vista === 'calendario' && <Calendario key={cat} />}
            {vista === 'lista' && <MiLista key={cat} />}
          </>
        )}
      </main>
      <Pie />
      <Ficha />
      <Cuentas />
      <div class="mensaje" role="status">{mensaje.value && <p key={mensaje.value.id}>{mensaje.value.texto}</p>}</div>
    </>
  );
}

function Cabecera() {
  const { cat, vista } = ruta.value;
  const siguiente: Record<Tema, Tema> = { auto: 'oscuro', oscuro: 'claro', claro: 'auto' };
  const nombre: Record<Tema, string> = { auto: 'como el sistema', oscuro: 'oscuro', claro: 'claro' };
  return (
    <header class={`cabecera${vista === 'tiers' ? ' encima' : ''}`}>
      <h1><a href={enlace(cat)}>¿Lo veo?</a></h1>
      <nav class="categorias" aria-label="Categorías">
        {CATEGORIAS.map((c) => (
          <a key={c.id} href={enlace(c.id, vista)} aria-current={cat === c.id ? 'page' : undefined}>{c.nombre}</a>
        ))}
      </nav>
      <Buscador />
      <button class="boton suave" onClick={() => (cuentasAbiertas.value = true)}>Cuentas</button>
      <button class="redondo" aria-label={`Tema ${nombre[tema.value]}. Cambiar a ${nombre[siguiente[tema.value]]}`} title={`Tema ${nombre[tema.value]}`} onClick={() => (tema.value = siguiente[tema.value])}>
        <Icono n={tema.value === 'auto' ? 'auto' : tema.value === 'claro' ? 'sol' : 'luna'} />
      </button>
    </header>
  );
}

const normal = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
/** Nombres listos para buscar. Con decenas de miles de títulos, prepararlos en cada tecla se nota. */
const nombres = new WeakMap<Titulo, [string, string]>();
function nombresDe(t: Titulo): [string, string] {
  let n = nombres.get(t);
  if (!n) nombres.set(t, (n = [normal(t.t), normal(t.t2 ?? '')]));
  return n;
}
/** Los que coinciden, primero los que empiezan así y luego los más votados: `n` de la categoría abierta y unos pocos de las otras. */
function buscarAqui(texto: string, k: Titulo['k'], n: number): Titulo[] {
  const mios: [number, Titulo][] = [];
  const ajenos: [number, Titulo][] = [];
  for (const t of titulos.value.values()) {
    let puntos = -1;
    for (const x of nombresDe(t)) {
      const i = x.indexOf(texto);
      if (i >= 0) puntos = Math.max(puntos, votos(t) + (i ? 0 : 1e9));
    }
    if (puntos < 0) continue;
    const [l, cabe] = t.k === k ? [mios, n] as const : [ajenos, 5] as const;
    if (l.length === cabe && puntos <= l[cabe - 1][0]) continue;
    const donde = l.findIndex(([p]) => p < puntos);
    l.splice(donde < 0 ? l.length : donde, 0, [puntos, t]);
    if (l.length > cabe) l.pop();
  }
  return [...mios, ...ajenos].map(([, t]) => t);
}
/** Prepara los nombres de a poco cuando llega un catálogo entero, para que la primera letra no espere. */
function prepararNombres(): void {
  const l = [...titulos.peek().values()].filter((t) => !nombres.has(t));
  const tanda = () => {
    for (const t of l.splice(-1500)) nombresDe(t);
    if (l.length) setTimeout(tanda, 30);
  };
  tanda();
}
function Buscador() {
  const q = useSignal('');
  const fuera = useSignal<{ q: string; l: Titulo[]; estado: 'buscando' | 'listo' | 'error' }>({ q: '', l: [], estado: 'listo' });
  const activo = useSignal(false);
  const caja = useRef<HTMLDivElement>(null);
  const { cat } = ruta.value;
  const { k, fuente, buscar } = porId[cat];
  const texto = normal(q.value.trim());
  const locales = useMemo(() => (texto.length < 2 ? [] : buscarAqui(texto, k, 12)), [texto, k, titulos.value]);
  useEffect(prepararNombres, [completas.value]);
  const ids = new Set(locales.map(claveDe));
  const otros = fuera.value.q === texto ? fuera.value.l.filter((t) => !ids.has(claveDe(t))) : [];

  useEffect(() => {
    if (texto.length < 3) return;
    const r = setTimeout(async () => {
      fuera.value = { q: texto, l: [], estado: 'buscando' };
      try {
        const l = await buscarFuera(cat, q.value.trim());
        if (fuera.value.q === texto) fuera.value = { q: texto, l, estado: 'listo' };
      } catch {
        if (fuera.value.q === texto) fuera.value = { q: texto, l: [], estado: 'error' };
      }
    }, 550);
    return () => clearTimeout(r);
  }, [texto, cat]);
  useEffect(() => {
    const f = (e: Event) => !caja.current?.contains(e.target as Node) && (activo.value = false);
    addEventListener('pointerdown', f);
    return () => removeEventListener('pointerdown', f);
  }, []);
  const ir = () => {
    // Lo encontrado afuera se guarda solo si se abre, para no mezclarlo con la tier list.
    agregar(otros.filter((t) => !titulos.value.has(claveDe(t))));
    activo.value = false;
    q.value = '';
  };
  return (
    <div class="buscador" ref={caja} onKeyDown={(e) => e.key === 'Escape' && (activo.value = false)}>
      <Icono n="buscar" />
      <input
        type="search" aria-label="Buscar un título" placeholder={buscar}
        value={q.value} onFocus={() => (activo.value = true)}
        onInput={(e) => { q.value = e.currentTarget.value; activo.value = true; }}
      />
      {activo.value && texto.length >= 2 && (
        <div class="resultados">
          <ul>
            {[...locales, ...otros].map((t) => {
              const n = nota(t);
              return (
                <li key={claveDe(t)}>
                  <a href={enlaceTitulo(t)} onClick={ir}>
                    <img src={t.img} alt="" width="34" height="48" />
                    <span>
                      <b>{t.t}</b>
                      <span>{[t.k === k ? null : porK[t.k].nombre, t.ini?.slice(0, 4), t.k === 'p' && t.est === 'completo' ? null : COMO_ESTA[t.est]].filter(Boolean).join(', ')}</span>
                    </span>
                    {n !== null && <span class={`nota t${tier(t)}`}>{dec(n)}</span>}
                  </a>
                </li>
              );
            })}
          </ul>
          {fuera.value.q === texto && fuera.value.estado === 'buscando' && <p>Buscando también en {fuente}</p>}
          {fuera.value.q === texto && fuera.value.estado === 'error' && <p>{fuente} no respondió. Estos son los títulos ya guardados.</p>}
          {!locales.length && !otros.length && fuera.value.q === texto && fuera.value.estado === 'listo' && <p>Nada con ese nombre. Prueba con el título original o cambia de categoría.</p>}
        </div>
      )}
    </div>
  );
}

function Pestanas() {
  const { cat, vista } = ruta.value;
  const pendientes = Object.values(lista.value)
    .filter((e) => e.clave[0] === porId[cat].k)
    .reduce((s, e) => s + sinVer(e, titulos.value.get(e.clave)), 0);
  // La portada llena la pantalla: quien llega a la tier list desde otra pestaña quiere ver la lista, no volver a pasar por ella.
  const tocada = useRef(false);
  useLayoutEffect(() => {
    if (!tocada.current) return;
    tocada.current = false;
    scrollTo(0, vista === 'tiers' ? document.querySelector<HTMLElement>('.cartel')!.getBoundingClientRect().bottom + scrollY : 0);
  }, [vista]);
  const P: [Vista, string][] = [['tiers', 'Tier list'], ['gratis', 'Ver gratis'], ['tabla', 'Tabla'], ['calendario', 'Calendario'], ['lista', 'Mi lista']];
  return (
    <div class="pestanas">
      <nav aria-label="Vistas">
        {P.map(([v, n]) => (
          <a key={v} href={enlace(cat, v)} aria-current={vista === v ? 'page' : undefined} onClick={() => (tocada.current = v !== vista)}>
            {n}
            {v === 'lista' && pendientes > 0 && <span class="cuenta" title={cuenta(pendientes, 'episodio sin ver', 'episodios sin ver')}>{pendientes}</span>}
          </a>
        ))}
      </nav>
      <EnVivo />
    </div>
  );
}

const Esqueleto = () => (
  <div class="tiers" aria-busy="true" aria-label="Cargando">
    {(['S', 'A', 'B'] as const).map((g) => (
      <section class={`tier t${g}`} key={g}>
        <header><h2>{g}</h2></header>
        <div class="fila">{Array.from({ length: 12 }, (_, i) => <span class="poster hueso" key={i}><span class="marco" /></span>)}</div>
      </section>
    ))}
  </div>
);

const FUENTES: Record<Categoria, ComponentChildren> = {
  anime: <>Notas de <a href="https://anilist.co">AniList</a>, <a href="https://kitsu.app">Kitsu</a> y <a href="https://myanimelist.net">MyAnimeList</a> (vía <a href="https://jikan.moe">Jikan</a>).</>,
  drama: (
    <>
      Notas de <a href="https://mydramalist.com">MyDramaList</a> (vía <a href="https://github.com/tbdsux/kuryana">Kuryana</a>, un servicio no oficial),{' '}
      <a href="https://bgm.tv">Bangumi</a> y <a href="https://www.tvmaze.com">TVmaze</a>.
    </>
  ),
  peliculas: <>Información por cortesía de <a href="https://www.imdb.com">IMDb</a>, usada con permiso. Títulos e imágenes de JustWatch.</>,
  series: <>Información por cortesía de <a href="https://www.imdb.com">IMDb</a>, usada con permiso. Horarios de <a href="https://www.tvmaze.com">TVmaze</a>.</>,
};
function Pie() {
  const { cat } = ruta.value;
  const g = generado.value[cat];
  minuto.value;
  return (
    <footer class="pie">
      <p>
        {FUENTES[cat]}{' '}
        {g > 0 && `Última recolección completa: ${diaCorto(g)}, ${hora(g)}`.replace(/\.?$/, '.')}
      </p>
      <p>
        Dónde ver cada título viene de <a href="https://www.justwatch.com">JustWatch</a>. Los videos se reproducen desde los canales oficiales de YouTube y desde{' '}
        <a href="https://archive.org">Internet Archive</a>; esta página no guarda ninguno.
      </p>
      <p>Página personal, sin relación con esas comunidades.</p>
      {matchMedia('(pointer: fine)').matches && (
        <p><button class="enlace" onClick={cambiarPuntero}>{punteroPropio.value ? 'Usar el puntero normal' : 'Usar el puntero de la página'}</button></p>
      )}
    </footer>
  );
}
