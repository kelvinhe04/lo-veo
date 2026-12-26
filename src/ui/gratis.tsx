import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { mostrar } from '../datos';
import { PAISES_VER, aqui as videos, claveDe, completoAqui, deCategoria, donde, elegirPais, pais, ruta, seVeAqui } from '../estado';
import { nota } from '../puntaje';
import { cuenta } from '../texto';
import type { Titulo } from '../tipos';
import { Poster, Vacio } from './piezas';

/** Lo que conviene saber de cada servicio antes de entrar. */
export const COMO_ES: Record<string, string> = {
  Kanopy: 'Sin anuncios, pide carné de una biblioteca', Hoopla: 'Sin anuncios, pide carné de una biblioteca', 'CaixaForum+': 'Sin anuncios, pide registrarse', Arte: 'Sin anuncios',
  'Rakuten Viki': 'Con anuncios; algunos episodios piden suscripción', iQIYI: 'Con anuncios; algunos episodios piden suscripción',
};

export const ElegirPais = ({ id }: { id: string }) => (
  <label class="pais" for={id}>
    País
    <select id={id} value={pais.value} onChange={(e) => elegirPais(e.currentTarget.value)}>
      {Object.entries(PAISES_VER).map(([c, n]) => <option key={c} value={c}>{n}</option>)}
    </select>
  </label>
);

const NO_HAY = {
  anime: 'Los canales oficiales de anime en YouTube solo emiten para Asia en casi todos los títulos.',
  drama: 'Prueba con otro país o vuelve mañana: los canales oficiales suben dramas nuevos cada semana.',
  peliculas: 'Prueba con otro país.',
  series: 'Las series casi nunca están completas en canales oficiales gratuitos. Abajo están los servicios que sí las pasan.',
};

export function Gratis() {
  const abiertos = useSignal<Record<string, number>>({});
  const l = deCategoria.value.filter((t) => donde.value[claveDe(t)]?.g || videos.value[claveDe(t)]).map((t) => [t, nota(t) ?? 0] as const).sort((a, b) => b[1] - a[1]).map(([t]) => t);
  const aqui = l.filter((t) => completoAqui(claveDe(t)));
  const parte = l.filter((t) => seVeAqui(claveDe(t)).length && !aqui.includes(t));
  const servicios = new Map<string, Titulo[]>();
  for (const t of l) for (const [n] of donde.value[claveDe(t)]?.g ?? []) servicios.set(n, [...(servicios.get(n) ?? []), t]);
  const grupos = [...servicios].sort((a, b) => b[1].length - a[1].length);
  const visibles = [...aqui, ...grupos.flatMap(([, x]) => x)].slice(0, 100).map(claveDe);
  useEffect(() => mostrar(visibles), [visibles.join()]);
  const { cat } = ruta.value;

  const grupo = (nombre: string, detalle: string, x: Titulo[]) => {
    const n = abiertos.value[nombre] ?? 18;
    return (
      <section class="servicio" key={nombre} aria-label={nombre}>
        <header>
          <h2>{nombre}</h2>
          <p>{cuenta(x.length, 'título', 'títulos')}. {detalle}.</p>
        </header>
        <div class="fila">{x.slice(0, n).map((t) => <Poster key={claveDe(t)} t={t} ancho={124} />)}</div>
        {x.length > n && (
          <button class="mas" onClick={() => (abiertos.value = { ...abiertos.value, [nombre]: n + 48 })}>{x.length - n > 48 ? `Ver 48 más de ${x.length - n}` : `Ver los ${x.length - n} que faltan`}</button>
        )}
      </section>
    );
  };
  return (
    <>
      <div class="filtros">
        <ElegirPais id="pais-gratis" />
        <span class="ayuda">Solo canales y servicios con permiso para pasar cada título, por eso no está todo.</span>
      </div>
      {aqui.length ? (
        grupo('Aquí mismo', cat === 'peliculas' ? 'Clásicos de dominio público, completos y sin anuncios' : 'Todos los episodios, en canales oficiales de YouTube que pueden traer anuncios', aqui)
      ) : (
        <Vacio titulo={`Nada completo para ver aquí mismo en ${PAISES_VER[pais.value]}`}><p>{NO_HAY[cat]}</p></Vacio>
      )}
      {parte.length > 0 && grupo('Solo algunos episodios', 'También se ven aquí mismo, pero el canal oficial no los ha puesto todos', parte)}
      {grupos.map(([n, x]) => grupo(n, COMO_ES[n] ?? 'Con anuncios', x))}
    </>
  );
}
