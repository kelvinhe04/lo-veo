import { computed, useSignal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { mostrar } from '../datos';
import { porId } from '../categorias';
import { PAISES_VER, claveDe, deCategoria, enlaceTitulo, esGratis, filtrar, filtro, minuto, orden, ordenar, pais, quitarFiltros, ruta, type Orden } from '../estado';
import { lista } from '../lista';
import { CORTES, MINIMO, nota, tier, votos } from '../puntaje';
import { cuenta, dec, epCorto, falta, genero as nombreGenero, nombrePais, nf } from '../texto';
import type { Tier, Titulo } from '../tipos';
import { Icono, Poster, Vacio } from './piezas';

/** Lo que pasa los filtros. Son decenas de miles de títulos: se calcula una vez y se guarda hasta que algo cambie. */
export const filtrados = computed((): Titulo[] => {
  const f = filtro.value;
  const mia = lista.value;
  return deCategoria.value.filter(
    (t) =>
      (f.estado === 'todos' ? t.est !== 'proximo' : t.est === f.estado) &&
      (!f.genero || t.gen.includes(f.genero)) &&
      (!f.anio || (t.temp ?? t.ini ?? '').startsWith(f.anio)) &&
      (!f.origen || t.org === f.origen) &&
      (!f.gratis || esGratis(claveDe(t))) &&
      (!f.sinVistos || !['completado', 'abandonado'].includes(mia[claveDe(t)]?.estado)),
  );
});
/** Los títulos repartidos por tier, cada uno en su orden. */
const porTier = computed(() => {
  const grupos: Record<Tier, [Titulo, number][]> = { S: [], A: [], B: [], C: [], D: [], '-': [] };
  for (const t of filtrados.value) grupos[tier(t)].push([t, nota(t) ?? 0]);
  for (const k of Object.keys(grupos) as Tier[])
    grupos[k].sort((a, b) => (k === '-' || orden.value === 'conocidos' ? b[0].pop - a[0].pop : b[1] - a[1] || votos(b[0]) - votos(a[0])));
  return grupos;
});
const opciones = computed(() => {
  const l = deCategoria.value;
  const alfabeto = (x: Iterable<string>, nombre: (s: string) => string) => [...x].map((s) => [s, nombre(s)] as const).sort((a, b) => a[1].localeCompare(b[1], 'es'));
  const generos = new Set<string>();
  const anios = new Set<string>();
  const origenes = new Set<string>();
  for (const t of l) {
    for (const g of t.gen) generos.add(g);
    const a = (t.temp ?? t.ini ?? '').slice(0, 4);
    if (a) anios.add(a);
    if (t.org) origenes.add(t.org);
  }
  return { generos: alfabeto(generos, nombreGenero), anios: [...anios].sort().reverse(), origenes: alfabeto(origenes, nombrePais) };
});
/** Dramas con nota cuyos votos todavía no se han leído: se leen por turnos y luego pasan a su tier. */
const porLeer = computed(() => porTier.value['-'].filter(([t]) => t.k === 'd' && t.src.mdl && !t.src.mdl[1]).length);
const conFecha = computed(() => deCategoria.value.filter((t) => t.prox));

const PRIMEROS: Record<Tier, number> = { S: 24, A: 24, B: 24, C: 24, D: 20, '-': 20 };
const ANCHO: Record<Tier, number> = { S: 176, A: 148, B: 126, C: 108, D: 94, '-': 94 };

export function Tiers() {
  const abiertos = useSignal<Partial<Record<Tier, number>>>({});
  const f = filtro.value;
  const todos = filtrados.value;
  const grupos = porTier.value;

  const cortes = CORTES[porId[ruta.value.cat].k];
  const filas = [...cortes.map(([t]) => t), '-' as Tier].map((t) => ({ t, l: grupos[t].slice(0, (abiertos.value[t] ?? 0) + PRIMEROS[t]) }));
  const visibles = filas.flatMap((x) => x.l.map(([t]) => claveDe(t)));
  useEffect(() => mostrar(visibles), [visibles.join()]);

  if (!todos.length)
    return (
      <Vacio titulo="Nada cumple con todos esos filtros">
        <button class="boton" onClick={quitarFiltros}>Quitar filtros</button>
      </Vacio>
    );
  return (
    <>
      <SalePronto />
      <div class="tiers">
        {filas.map(({ t, l }, i) => {
          if (!l.length && (t === '-' || f.estado === 'proximo')) return null;
          const total = grupos[t].length;
          const techo = i > 0 && t !== '-' ? cortes[i - 1][1] : null;
          return (
            <section class={`tier t${t === '-' ? 'n' : t}`} key={t} aria-label={t === '-' ? 'Sin votos suficientes' : `Tier ${t}`}>
              <header>
                {t === '-' ? <h2 class="palabra">Sin votos suficientes</h2> : <h2>{t}</h2>}
                <p>
                  {t === '-' ? 'Por popularidad' : t === 'S' ? `${dec(cortes[0][1])} o más` : t === 'D' ? `Menos de ${dec(techo!)}` : `De ${dec(cortes[i][1])} a ${dec(techo!)}`}
                </p>
                <p>{cuenta(total, 'título', 'títulos')}</p>
                {t === '-' && porLeer.value > 0 && <p class="por-leer">De {nf.format(porLeer.value)} falta leer los votos. Se leen por turnos y luego pasan a su tier.</p>}
              </header>
              <div class="fila">
                {l.map(([x]) => <Poster key={x.id} t={x} ancho={ANCHO[t]} />)}
                {!l.length && <p class="hueco">Ninguno llega a esta nota con los filtros puestos.</p>}
              </div>
              {total > l.length && (
                <button class="mas" onClick={() => (abiertos.value = { ...abiertos.value, [t]: (abiertos.value[t] ?? 0) + 48 })}>
                  {total - l.length > 48 ? `Ver 48 más de ${total - l.length}` : `Ver los ${total - l.length} que faltan`}
                </button>
              )}
            </section>
          );
        })}
      </div>
      <ComoSeCalcula />
    </>
  );
}

/** Una fila más larga que la página. Un mouse normal no se mueve de lado: lleva flechas, y una barra que se puede arrastrar. */
function Fila({ children }: { children: ComponentChildren }) {
  const fila = useRef<HTMLUListElement>(null);
  const antes = useSignal(false);
  const despues = useSignal(false);
  const mirar = () => {
    const { scrollLeft, clientWidth, scrollWidth } = fila.current!;
    antes.value = scrollLeft > 4;
    despues.value = scrollLeft + clientWidth < scrollWidth - 4;
  };
  useEffect(() => {
    const o = new ResizeObserver(mirar);
    o.observe(fila.current!);
    return () => o.disconnect();
  }, []);
  // Los títulos cambian de un filtro a otro, y con ellos el largo.
  useEffect(mirar);
  const mover = (hacia: 1 | -1) => fila.current!.scrollBy({ left: hacia * fila.current!.clientWidth * 0.8, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  const cabe = !antes.value && !despues.value;
  return (
    <>
      {!cabe && <button class="redondo" aria-label="Ver los anteriores" title="Anteriores" disabled={!antes.value} onClick={() => mover(-1)}><Icono n="izquierda" /></button>}
      <ul ref={fila} onScroll={mirar}>{children}</ul>
      {!cabe && <button class="redondo" aria-label="Ver los siguientes" title="Siguientes" disabled={!despues.value} onClick={() => mover(1)}><Icono n="derecha" /></button>}
    </>
  );
}

function SalePronto() {
  const s = minuto.value;
  const mia = lista.value;
  if (filtro.value.estado === 'completo') return null;
  const l = conFecha.value
    .filter((t) => t.prox && t.prox.at > s && t.prox.at < s + (t.k === 'p' ? 30 : 3) * 86400)
    // Lo que sigue la persona va primero; el resto, lo más popular del momento.
    .sort((a, b) => Number(!!mia[claveDe(b)]) - Number(!!mia[claveDe(a)]) || b.pop - a.pop)
    .slice(0, 12)
    .sort((a, b) => a.prox!.at - b.prox!.at);
  if (!l.length) return null;
  return (
    <section class="pronto" aria-label="Próximos episodios">
      <h2>Sale pronto</h2>
      <Fila>
        {l.map((t) => (
          <li key={t.id}>
            <a href={enlaceTitulo(t)}>
              <img src={t.img} alt="" loading="lazy" width="44" height="62" />
              <span>
                <b>{t.t}</b>
                <span>{t.k === 'p' ? 'Se estrena' : epCorto(t.prox!)} en {falta(t.prox!.at, s)}</span>
              </span>
            </a>
          </li>
        ))}
      </Fila>
    </section>
  );
}

function ComoSeCalcula() {
  const { cat } = ruta.value;
  const { k } = porId[cat];
  const hayMal = k === 'a' && deCategoria.value.some((t) => t.src.mal);
  const minimo = nf.format(MINIMO[k]);
  return (
    <details class="calculo">
      <summary>Cómo se calcula la nota</summary>
      {k === 'a' ? (
        <p>
          {hayMal ? 'Se combinan las calificaciones de AniList, Kitsu y MyAnimeList.' : 'Se combinan las calificaciones de AniList y Kitsu. MyAnimeList se suma en cuanto vuelva a responder el servicio que la lee.'} Cada página pesa según cuántos votos tiene, y un título con pocos votos se
          acerca al promedio general hasta que junte más. Hacen falta {minimo} votos para entrar en la lista.
        </p>
      ) : k === 'd' ? (
        <p>
          La nota sale de los votos de MyDramaList, la comunidad más grande de dramas asiáticos. Un título con pocos votos se acerca al promedio general
          hasta que junte más, y hacen falta {minimo} para entrar en la lista. Bangumi y TVmaze aparecen en cada ficha como segunda opinión. En dramas la gente
          califica más alto que en anime, por eso los cortes son distintos.
        </p>
      ) : (
        <p>
          La nota sale de los votos de IMDb. Un título con pocos votos se acerca al promedio general hasta que junte más, y hacen falta {minimo} para entrar
          en la lista. TMDB{k === 's' ? ', TVmaze' : ''} y la crítica de Rotten Tomatoes aparecen en cada ficha como segunda opinión. El anime y los dramas chinos no salen aquí porque
          tienen su propia lista.
        </p>
      )}
      {k === 'a' || k === 'd' ? (
        <p>
          Los votos se vuelven a leer mientras tienes la página abierta, y un título cambia de tier en cuanto su nota cruza el corte. Si pasa un rato sin
          movimiento es porque esa comunidad todavía no publica votos nuevos.
        </p>
      ) : (
        <p>IMDb publica sus votos una vez al día, así que aquí los cambios se ven de un día para otro y no minuto a minuto.</p>
      )}
    </details>
  );
}

const ESTADOS = [
  ['todos', 'Todos'],
  ['emision', 'En emisión'],
  ['completo', 'Completos'],
  ['proximo', 'Por estrenar'],
] as const;

export function Filtros() {
  const f = filtro.value;
  const { generos, anios, origenes } = opciones.value;
  const activos = f.estado !== 'todos' || f.genero || f.anio || f.origen || f.sinVistos || f.gratis;
  const peli = ruta.value.cat === 'peliculas';
  const elegir = (campo: 'genero' | 'anio' | 'origen') => (e: Event) => filtrar({ [campo]: (e.currentTarget as HTMLSelectElement).value });
  return (
    <div class="filtros">
      <div class="segmentos" role="group" aria-label="Estado">
        {ESTADOS.filter(([v]) => !peli || v === 'todos' || v === 'proximo').map(([v, n]) => (
          <button key={v} aria-pressed={f.estado === v} onClick={() => filtrar({ estado: v })}>{peli && v === 'todos' ? 'Estrenadas' : n}</button>
        ))}
      </div>
      <select aria-label="Género" value={f.genero} onChange={elegir('genero')}>
        <option value="">Género</option>
        {generos.map(([g, n]) => <option key={g} value={g}>{n}</option>)}
      </select>
      <select aria-label="Año" value={f.anio} onChange={elegir('anio')}>
        <option value="">Año</option>
        {anios.map((a) => <option key={a} value={a}>{a}</option>)}
      </select>
      <select aria-label="Origen" value={f.origen} onChange={elegir('origen')}>
        <option value="">Origen</option>
        {origenes.map(([o, n]) => <option key={o} value={o}>{n}</option>)}
      </select>
      {ruta.value.vista === 'tiers' && (
        <select aria-label="Orden dentro de cada tier" value={orden.value} onChange={(e) => ordenar(e.currentTarget.value as Orden)}>
          <option value="conocidos">Más conocidos</option>
          <option value="nota">Mejor nota</option>
        </select>
      )}
      <div class="casillas">
        <label class="casilla">
          <input type="checkbox" checked={f.gratis} onChange={(e) => filtrar({ gratis: e.currentTarget.checked })} />
          Gratis en {PAISES_VER[pais.value]}
        </label>
        <label class="casilla">
          <input type="checkbox" checked={f.sinVistos} onChange={(e) => filtrar({ sinVistos: e.currentTarget.checked })} />
          Ocultar lo que ya vi
        </label>
      </div>
      {activos && <button class="enlace" onClick={quitarFiltros}>Quitar filtros</button>}
    </div>
  );
}
