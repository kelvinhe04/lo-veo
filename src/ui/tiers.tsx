import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { mostrar } from '../datos';
import { claveDe, deCategoria, enlaceTitulo, filtrar, filtro, minuto, quitarFiltros, ruta } from '../estado';
import { lista } from '../lista';
import { CORTES, nota, tier, votos } from '../puntaje';
import { PAISES, cuenta, dec, falta, genero as nombreGenero, nombreEp } from '../texto';
import type { Tier, Titulo } from '../tipos';
import { Poster, Vacio } from './piezas';

/** Lo que pasa los filtros, de mejor a peor nota. */
export function filtrados(): Titulo[] {
  const f = filtro.value;
  const mia = lista.value;
  return deCategoria.value.filter(
    (t) =>
      (f.estado === 'todos' ? t.est !== 'proximo' : t.est === f.estado) &&
      (!f.genero || t.gen.includes(f.genero)) &&
      (!f.anio || (t.temp ?? t.ini ?? '').startsWith(f.anio)) &&
      (!f.origen || t.org === f.origen) &&
      (!f.sinVistos || !['completado', 'abandonado'].includes(mia[claveDe(t)]?.estado)),
  );
}

const PRIMEROS: Record<Tier, number> = { S: 24, A: 24, B: 24, C: 24, D: 20, '-': 20 };
const ANCHO: Record<Tier, number> = { S: 156, A: 132, B: 116, C: 102, D: 92, '-': 92 };

export function Tiers() {
  const abiertos = useSignal<Partial<Record<Tier, number>>>({});
  const f = filtro.value;
  const todos = filtrados();
  const grupos: Record<Tier, [Titulo, number][]> = { S: [], A: [], B: [], C: [], D: [], '-': [] };
  for (const t of todos) grupos[tier(t)].push([t, nota(t) ?? 0]);
  for (const k of Object.keys(grupos) as Tier[])
    grupos[k].sort((a, b) => (k === '-' ? b[0].pop - a[0].pop : b[1] - a[1] || votos(b[0]) - votos(a[0])));

  const cortes = CORTES[ruta.value.cat === 'anime' ? 'a' : 'd'];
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
              </header>
              <div class="fila">
                {l.map(([x]) => <Poster key={x.id} t={x} ancho={ANCHO[t]} />)}
                {!l.length && <p class="hueco">Ninguno llega a esta nota con los filtros puestos.</p>}
              </div>
              {total > l.length && (
                <button class="mas" onClick={() => (abiertos.value = { ...abiertos.value, [t]: (abiertos.value[t] ?? 0) + 48 })}>
                  Ver {Math.min(48, total - l.length)} más de {total - l.length}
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

function SalePronto() {
  const s = minuto.value;
  const mia = lista.value;
  if (filtro.value.estado === 'completo') return null;
  const l = deCategoria.value
    .filter((t) => t.prox && t.prox.at > s && t.prox.at < s + 3 * 86400)
    // Lo que sigue la persona va primero; el resto, lo más popular del momento.
    .sort((a, b) => Number(!!mia[claveDe(b)]) - Number(!!mia[claveDe(a)]) || b.pop - a.pop)
    .slice(0, 12)
    .sort((a, b) => a.prox!.at - b.prox!.at);
  if (!l.length) return null;
  return (
    <section class="pronto" aria-label="Próximos episodios">
      <h2>Sale pronto</h2>
      <ul>
        {l.map((t) => (
          <li key={t.id}>
            <a href={enlaceTitulo(t)}>
              <img src={t.img} alt="" loading="lazy" width="38" height="54" />
              <span>
                <b>{t.t}</b>
                <span>Ep {nombreEp(t.prox!)} en {falta(t.prox!.at, s)}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ComoSeCalcula() {
  const anime = ruta.value.cat === 'anime';
  const hayMal = anime && deCategoria.value.some((t) => t.src.mal);
  return (
    <details class="calculo">
      <summary>Cómo se calcula la nota</summary>
      {anime ? (
        <p>
          {hayMal ? 'Se combinan las calificaciones de AniList, Kitsu y MyAnimeList.' : 'Se combinan las calificaciones de AniList y Kitsu. MyAnimeList se suma en cuanto vuelva a responder el servicio que la lee.'} Cada página pesa según cuántos votos tiene, y un título con pocos votos se
          acerca al promedio general hasta que junte más. Hacen falta 60 votos para entrar en la lista.
        </p>
      ) : (
        <p>
          La nota sale de los votos de MyDramaList, la comunidad más grande de dramas asiáticos. Un título con pocos votos se acerca al promedio general
          hasta que junte más, y hacen falta 25 para entrar en la lista. Bangumi y TVmaze aparecen en cada ficha como segunda opinión. En dramas la gente
          califica más alto que en anime, por eso los cortes son distintos.
        </p>
      )}
      <p>
        Los votos se vuelven a leer mientras tienes la página abierta, y un título cambia de tier en cuanto su nota cruza el corte. Si pasa un rato sin
        movimiento es porque esa comunidad todavía no publica votos nuevos.
      </p>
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
  const l = deCategoria.value;
  const generos = [...new Set(l.flatMap((t) => t.gen))].map((g) => [g, nombreGenero(g)]).sort((a, b) => a[1].localeCompare(b[1], 'es'));
  const anios = [...new Set(l.map((t) => (t.temp ?? t.ini ?? '').slice(0, 4)).filter(Boolean))].sort().reverse();
  const origenes = [...new Set(l.map((t) => t.org).filter(Boolean))] as string[];
  const activos = f.estado !== 'todos' || f.genero || f.anio || f.origen || f.sinVistos;
  const elegir = (campo: 'genero' | 'anio' | 'origen') => (e: Event) => filtrar({ [campo]: (e.currentTarget as HTMLSelectElement).value });
  return (
    <div class="filtros">
      <div class="segmentos" role="group" aria-label="Estado">
        {ESTADOS.map(([v, n]) => (
          <button key={v} aria-pressed={f.estado === v} onClick={() => filtrar({ estado: v })}>{n}</button>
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
        {origenes.map((o) => <option key={o} value={o}>{PAISES[o] ?? o}</option>)}
      </select>
      <label class="casilla">
        <input type="checkbox" checked={f.sinVistos} onChange={(e) => filtrar({ sinVistos: e.currentTarget.checked })} />
        Ocultar lo que ya vi
      </label>
      {activos && <button class="enlace" onClick={quitarFiltros}>Quitar filtros</button>}
    </div>
  );
}
