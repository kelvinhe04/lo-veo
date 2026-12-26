import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { mostrar } from '../datos';
import { porK } from '../categorias';
import { claveDe, enlaceTitulo, historial, minuto, quitarFiltros, ruta } from '../estado';
import { PRINCIPAL, nota, tier, votos } from '../puntaje';
import { corto, dec, epCorto, falta, fechaTexto, minutos, nf, ritmo } from '../texto';
import type { Titulo } from '../tipos';
import { recientes } from '../datos';
import { Vacio } from './piezas';
import { filtrados } from './tiers';

type Col = 'nota' | 'votos' | 'hoy' | 'pop' | 'prox' | 'eps';
const COLS: [Col, string][] = [
  ['nota', 'Nota'],
  ['votos', 'Votos'],
  ['hoy', 'Votos de hoy'],
  ['pop', 'La siguen'],
  ['prox', 'Próximo episodio'],
  ['eps', 'Episodios'],
];

/** Votos ganados desde la primera foto del día. */
export function votosHoy(t: Titulo): number | null {
  const h = historial.value[porK[t.k].id][t.id];
  const v = t.src[PRINCIPAL[t.k]]?.[1];
  // IMDb solo cambia una vez al día: "hoy" es la diferencia con la foto anterior.
  const u = t.k === 'p' || t.k === 's' ? h?.at(-2) : h?.at(-1);
  return u && v ? v - u[2] : null;
}

export function Tabla() {
  const { cat } = ruta.value;
  const cine = cat === 'peliculas' || cat === 'series';
  // En cine "la siguen" sería repetir los votos.
  const base = filtrados.value;
  // Con un solo día de datos de IMDb todavía no hay contra qué comparar.
  const hayHoy = !cine || base.some((t) => votosHoy(t) !== null);
  const cols = COLS.filter(([k]) => !(k === 'hoy' && !hayHoy) && !(cine && k === 'pop') && !(cat === 'peliculas' && k === 'eps')).map(([k, n]) => [k, cat === 'peliculas' && k === 'prox' ? 'Estreno' : n] as const);
  const orden = useSignal<{ c: Col; sube: boolean }>({ c: 'nota', sube: false });
  const cuantos = useSignal(60);
  const { c, sube } = orden.value;
  const s = minuto.value;
  const valor = (t: Titulo): number | null =>
    c === 'nota' ? nota(t) : c === 'votos' ? votos(t) : c === 'hoy' ? votosHoy(t) : c === 'pop' ? t.pop : c === 'eps' ? t.eps : t.prox && t.prox.at > s ? t.prox.at : null;
  const todos = base
    .map((t) => [t, valor(t)] as const)
    .sort(([, a], [, b]) => (a === null ? (b === null ? 0 : 1) : b === null ? -1 : sube ? a - b : b - a));
  const l = todos.slice(0, cuantos.value);
  const claves = l.map(([t]) => claveDe(t));
  useEffect(() => mostrar(claves), [claves.join()]);
  const ordenar = (n: Col) => (orden.value = c === n ? { c, sube: !sube } : { c: n, sube: n === 'prox' });

  if (!l.length)
    return (
      <Vacio titulo="Nada cumple con todos esos filtros">
        <button class="boton" onClick={quitarFiltros}>Quitar filtros</button>
      </Vacio>
    );
  return (
    <div class="tabla-caja">
      <table class="tabla">
        <thead>
          <tr>
            <th class="n">N.º</th>
            <th>Título</th>
            {cols.map(([k, n]) => (
              <th key={k} class={`c-${k}`} aria-sort={c === k ? (sube ? 'ascending' : 'descending') : undefined}>
                <button onClick={() => ordenar(k)}>{n}</button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {l.map(([t], i) => {
            const n = nota(t);
            const g = tier(t);
            const hoy = votosHoy(t);
            return (
              <tr key={t.id} class={recientes.value.has(claveDe(t)) ? 'cambio' : ''}>
                <td class="n">{i + 1}</td>
                <td class="t">
                  <a href={enlaceTitulo(t)}>
                    <img src={t.img} alt="" loading="lazy" width="36" height="51" />
                    <span>
                      <b>{t.t}</b>
                      {t.t2 && <span>{t.t2}</span>}
                    </span>
                  </a>
                </td>
                <td class="c-nota">
                  <span class={`ficha-tier t${g === '-' ? 'n' : g}`}>{g === '-' ? '?' : g}</span>
                  {n === null ? 'Sin nota' : dec(n, 2)}
                </td>
                <td class="c-votos"><span>{nf.format(votos(t))}</span></td>
                {hayHoy && <td class="c-hoy">{hoy === null ? '' : hoy > 0 ? `+${nf.format(hoy)}` : '0'}</td>}
                {!cine && <td class="c-pop">{corto(t.pop)}</td>}
                <td class="c-prox">
                  {t.k === 'p' && t.est === 'completo' ? [fechaTexto(t.ini), t.dur && minutos(t.dur)].filter(Boolean).join(', ') : t.est === 'completo' ? 'Completo' : t.prox && t.prox.at > s ? (
                    <>
                      <b>{t.est === 'proximo' ? 'Estreno' : epCorto(t.prox)} en {falta(t.prox.at, s)}</b>
                      <span>{ritmo(t)}</span>
                    </>
                  ) : t.est === 'proximo' ? 'Por estrenar' : t.est === 'emision' ? 'En emisión, sin fecha' : t.k === 's' ? 'Entre temporadas' : 'En pausa'}
                </td>
                {cat !== 'peliculas' && <td class="c-eps">{t.est === 'completo' || t.emi == null ? (t.eps ?? '?') : `${t.emi} de ${t.eps ?? '?'}`}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      {todos.length > l.length && (
        <button class="boton" onClick={() => (cuantos.value += 100)}>Ver más ({todos.length - l.length})</button>
      )}
      {ruta.value.cat === 'drama' && <p class="nota-pie">En dramas, "La siguen" es la cantidad de personas que lo tienen en su lista de MyDramaList.</p>}
    </div>
  );
}
