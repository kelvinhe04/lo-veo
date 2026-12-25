import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { mostrar } from '../datos';
import { avisar, claveDe, deCategoria, enlaceTitulo, minuto, ruta } from '../estado';
import { descargarCalendario, lista } from '../lista';
import { dia, epCorto, hora } from '../texto';
import type { Titulo } from '../tipos';
import { Icono, Nota, Vacio } from './piezas';

interface Tanda {
  t: Titulo;
  at: number;
  eps: number[];
}

/** Todo lo que sale en los próximos días, juntando los episodios que estrenan a la misma hora. */
function tandas(l: Titulo[], s: number, dias: number): Tanda[] {
  const r: Tanda[] = [];
  for (const t of l) {
    const ag = (t as Titulo & { ag?: Record<string, number> }).ag;
    const mapa = new Map<number, number[]>();
    if (ag) for (const [ep, at] of Object.entries(ag)) if (at > s) mapa.set(at, [...(mapa.get(at) ?? []), Number(ep)]);
    if (!mapa.size && t.prox && t.prox.at > s) mapa.set(t.prox.at, t.prox.hasta ? [t.prox.ep, t.prox.hasta] : [t.prox.ep]);
    for (const [at, eps] of mapa) if (at < s + dias * 86400) r.push({ t, at, eps: eps.sort((a, b) => a - b) });
  }
  return r.sort((a, b) => a.at - b.at || b.t.pop - a.t.pop);
}

export function Calendario() {
  const solo = useSignal(false);
  const s = minuto.value;
  const mia = lista.value;
  const sigue = (t: Titulo) => ['viendo', 'pendiente'].includes(mia[claveDe(t)]?.estado);
  const base = deCategoria.value.filter((t) => !solo.value || sigue(t));
  const peli = ruta.value.cat === 'peliculas';
  // Las películas se anuncian con meses; los episodios, con días.
  const todo = tandas(base, s, peli ? 365 : 7);
  const plazo = peli ? 'en los próximos meses' : 'en los próximos siete días';
  const dias = new Map<string, Tanda[]>();
  for (const x of todo) dias.set(dia(x.at), [...(dias.get(dia(x.at)) ?? []), x]);
  const claves = [...new Set(todo.map((x) => claveDe(x.t)))];
  useEffect(() => mostrar(claves), [claves.join()]);
  const bajar = () => {
    if (!descargarCalendario(base.filter((t) => t.prox && sigue(t)), 'mis-estrenos')) avisar('Primero agrega a tu lista algo que esté en emisión.');
  };
  return (
    <>
      <div class="filtros">
        <label class="casilla">
          <input type="checkbox" checked={solo.value} onChange={(e) => (solo.value = e.currentTarget.checked)} />
          Solo lo que sigo
        </label>
        <button class="boton suave" onClick={bajar}>
          <Icono n="calendario" />
          Llevar lo que sigo a mi calendario
        </button>
        {!peli && <span class="ayuda">Las horas están en tu zona horaria.</span>}
      </div>
      {!todo.length ? (
        <Vacio titulo={solo.value ? `Nada de lo que sigues sale ${plazo}` : `No hay estrenos con fecha ${plazo}`}>
          {solo.value && <button class="boton" onClick={() => (solo.value = false)}>Ver todos los estrenos</button>}
        </Vacio>
      ) : (
        <div class="calendario">
          {[...dias].map(([d, l]) => (
            <section key={d}>
              <h2>{d}</h2>
              <ul>
                {l.map((x) => (
                  <li key={`${x.t.id}-${x.at}`} class={sigue(x.t) ? 'sigo' : ''}>
                    <a href={enlaceTitulo(x.t)}>
                      {!peli && <time>{x.t.prox?.aprox ? 'Sin hora' : hora(x.at)}</time>}
                      <img src={x.t.img} alt="" loading="lazy" width="36" height="51" />
                      <span>
                        <b>{x.t.t}</b>
                        <span>
                          {peli ? 'Estreno' : x.t.prox?.temp ? `${epCorto({ ...x.t.prox, ep: x.eps[0], hasta: x.eps[1] })}` : x.eps[0] === 1 ? 'Estreno' : x.eps.length > 1 ? `Episodios ${x.eps[0]} al ${x.eps.at(-1)}` : `Episodio ${x.eps[0]}`}
                          {x.t.eps && !peli && x.t.k !== 's' ? ` de ${x.t.eps}` : ''}
                          {x.eps.at(-1) === x.t.eps && !peli && x.t.k !== 's' ? ', final' : ''}
                        </span>
                      </span>
                      <Nota t={x.t} />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
