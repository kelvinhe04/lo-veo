import { useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { agregar, buscarFuera } from '../datos';
import {
  carga, claveDe, cuentasAbiertas, deCategoria, enlace, enlaceTitulo, generado, mensaje, minuto, ruta, tema, titulos, type Tema, type Vista,
} from '../estado';
import { lista, sinVer } from '../lista';
import { nota } from '../puntaje';
import { cuenta, dec, diaCorto, hora } from '../texto';
import type { Categoria, Titulo } from '../tipos';
import { Calendario } from './calendario';
import { Cuentas } from './cuentas';
import { Ficha } from './ficha';
import { MiLista } from './milista';
import { EnVivo, Icono, Vacio } from './piezas';
import { Tabla } from './tabla';
import { Filtros, Tiers } from './tiers';

export function App() {
  const { cat, vista } = ruta.value;
  return (
    <>
      <Cabecera />
      <Selector />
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
  const siguiente: Record<Tema, Tema> = { auto: 'oscuro', oscuro: 'claro', claro: 'auto' };
  const nombre: Record<Tema, string> = { auto: 'como el sistema', oscuro: 'oscuro', claro: 'claro' };
  return (
    <header class="cabecera">
      <h1><a href={enlace(ruta.value.cat)}>¿Lo veo?</a></h1>
      <Buscador />
      <button class="boton suave" onClick={() => (cuentasAbiertas.value = true)}>Cuentas</button>
      <button class="redondo" aria-label={`Tema ${nombre[tema.value]}. Cambiar a ${nombre[siguiente[tema.value]]}`} title={`Tema ${nombre[tema.value]}`} onClick={() => (tema.value = siguiente[tema.value])}>
        <Icono n={tema.value === 'auto' ? 'auto' : tema.value === 'claro' ? 'sol' : 'luna'} />
      </button>
    </header>
  );
}

const normal = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
function Buscador() {
  const q = useSignal('');
  const fuera = useSignal<{ q: string; l: Titulo[]; estado: 'buscando' | 'listo' | 'error' }>({ q: '', l: [], estado: 'listo' });
  const activo = useSignal(false);
  const caja = useRef<HTMLDivElement>(null);
  const { cat } = ruta.value;
  const texto = normal(q.value.trim());
  const locales = texto.length < 2 ? [] : deCategoria.value
    .filter((t) => normal(t.t).includes(texto) || (t.t2 && normal(t.t2).includes(texto)))
    .sort((a, b) => Number(normal(b.t).startsWith(texto)) - Number(normal(a.t).startsWith(texto)) || b.pop - a.pop)
    .slice(0, 8);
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
        type="search" aria-label={`Buscar ${cat === 'anime' ? 'anime' : 'C-drama'}`} placeholder={cat === 'anime' ? 'Buscar un anime' : 'Buscar un C-drama, también en chino'}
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
                      <span>{[t.ini?.slice(0, 4), { completo: 'completo', emision: 'en emisión', proximo: 'por estrenar', pausa: 'en pausa', cancelado: 'cancelado' }[t.est]].filter(Boolean).join(', ')}</span>
                    </span>
                    {n !== null && <span class="nota">{dec(n)}</span>}
                  </a>
                </li>
              );
            })}
          </ul>
          {fuera.value.q === texto && fuera.value.estado === 'buscando' && <p>Buscando también en {cat === 'anime' ? 'AniList' : 'MyDramaList'}</p>}
          {fuera.value.q === texto && fuera.value.estado === 'error' && <p>{cat === 'anime' ? 'AniList' : 'MyDramaList'} no respondió. Estos son los títulos ya guardados.</p>}
          {!locales.length && !otros.length && fuera.value.q === texto && fuera.value.estado === 'listo' && <p>Nada con ese nombre en {cat === 'anime' ? 'anime' : 'C-drama'}. Prueba con el título original.</p>}
        </div>
      )}
    </div>
  );
}

function Selector() {
  const { cat, vista } = ruta.value;
  const total = (k: 'a' | 'd') => {
    let n = 0;
    for (const t of titulos.value.values()) if (t.k === k && t.est === 'emision') n++;
    return n;
  };
  const uno = (c: Categoria, nombre: string, k: 'a' | 'd') => (
    <a class={`mundo ${c}`} href={enlace(c, vista)} aria-current={cat === c ? 'page' : undefined}>
      <span class="nombre">{nombre}</span>
      <span class="aire">{total(k) ? `${cuenta(total(k), 'título', 'títulos')} en emisión` : ' '}</span>
    </a>
  );
  return (
    <nav class="selector" aria-label="Categoría">
      {uno('anime', 'Anime', 'a')}
      {uno('drama', 'C-drama', 'd')}
    </nav>
  );
}

function Pestanas() {
  const { cat, vista } = ruta.value;
  const pendientes = Object.values(lista.value)
    .filter((e) => e.clave[0] === (cat === 'anime' ? 'a' : 'd'))
    .reduce((s, e) => s + sinVer(e, titulos.value.get(e.clave)), 0);
  const P: [Vista, string][] = [['tiers', 'Tier list'], ['tabla', 'Tabla'], ['calendario', 'Calendario'], ['lista', 'Mi lista']];
  return (
    <div class="pestanas">
      <nav aria-label="Vistas">
        {P.map(([v, n]) => (
          <a key={v} href={enlace(cat, v)} aria-current={vista === v ? 'page' : undefined}>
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

function Pie() {
  const { cat } = ruta.value;
  const g = generado.value[cat];
  minuto.value;
  return (
    <footer class="pie">
      <p>
        {cat === 'anime' ? (
          <>Datos de <a href="https://anilist.co">AniList</a>, <a href="https://kitsu.app">Kitsu</a> y <a href="https://myanimelist.net">MyAnimeList</a> (vía <a href="https://jikan.moe">Jikan</a>).</>
        ) : (
          <>Datos de <a href="https://mydramalist.com">MyDramaList</a> (vía <a href="https://github.com/tbdsux/kuryana">Kuryana</a>, un servicio no oficial), <a href="https://bgm.tv">Bangumi</a> y <a href="https://www.tvmaze.com">TVmaze</a>.</>
        )}{' '}
        {g > 0 && `Última recolección completa: ${diaCorto(g)}, ${hora(g)}.`}
      </p>
      <p>Página personal, sin relación con esas comunidades.</p>
    </footer>
  );
}
