import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { mostrar, refrescarAnime, traer } from '../datos';
import { porId } from '../categorias';
import { cuentasAbiertas, enlace, enlaceTitulo, minuto, ruta, titulos } from '../estado';
import { ESTADOS, anotar, lista, pedirPermiso, permiso, sinVer } from '../lista';
import { tierDeNota } from '../puntaje';
import { cuenta, epCorto, falta } from '../texto';
import type { Entrada, EstadoLista, K, Tier, Titulo } from '../tipos';
import { Icono, Poster, Vacio } from './piezas';

/** El título en vivo o, si no está cargado, uno armado con lo que se guardó en la lista. */
export const deEntrada = (e: Entrada): Titulo =>
  titulos.value.get(e.clave) ?? {
    k: e.clave[0] as K, id: Number(e.clave.slice(2)), slug: e.slug, mal: e.mal, t: e.t, img: e.img, est: 'completo', eps: e.eps, dur: null, prox: null,
    ini: null, fin: null, gen: [], pop: 0, src: {},
  };

export function MiLista() {
  const { cat } = ruta.value;
  const { k, ninguno } = porId[cat];
  const elegido = useSignal<EstadoLista | 'notas' | null>(null);
  const cuantos = useSignal(60);
  const mias = Object.values(lista.value).filter((e) => e.clave[0] === k);
  const elegir = (x: EstadoLista | 'notas') => {
    elegido.value = x;
    cuantos.value = 60;
  };
  const de = (x: EstadoLista) => mias.filter((e) => e.estado === x);
  // Una película se tiene pendiente o ya se vio; los otros estados solo salen si se importó alguno.
  const estados = (Object.keys(ESTADOS) as EstadoLista[]).filter((x) => k !== 'p' || x === 'pendiente' || x === 'completado' || de(x).length);
  const nombre = (x: EstadoLista) => (k === 'p' && x === 'completado' ? 'Vistas' : ESTADOS[x]);
  // Mientras no se elija otra cosa, se abre en lo primero que tenga algo.
  const modo = elegido.value ?? estados.find((x) => de(x).length) ?? 'viendo';
  const enModo = mias
    .filter((e) => (modo === 'notas' ? e.nota > 0 : e.estado === modo))
    .sort((a, b) =>
      modo === 'notas' ? b.nota - a.nota : sinVer(b, titulos.value.get(b.clave)) - sinVer(a, titulos.value.get(a.clave)) || b.cambio - a.cambio,
    );
  // Una lista importada puede traer miles de títulos: se dibujan por partes.
  const visibles = enModo.slice(0, cuantos.value);
  const claves = visibles.map((e) => e.clave);
  useEffect(() => {
    mostrar(claves);
    // Lo importado de otra página puede no venir en los datos recolectados: se pide aparte.
    const faltan = visibles.filter((e) => !titulos.value.has(e.clave));
    if (cat === 'anime' && faltan.length) void Promise.allSettled(partir(faltan.map((e) => Number(e.clave.slice(2)))).map(refrescarAnime));
    else for (const e of faltan.slice(0, 8)) void traer(cat, Number(e.clave.slice(2)), e.slug).catch(() => {});
  }, [claves.join()]);

  if (!mias.length)
    return (
      <Vacio titulo={`Aún no llevas ${ninguno}`}>
        <p>Abre cualquier título y elige {k === 'p' ? '"Pendiente" o "Ya la vi"' : '"Viendo" o "Pendiente"'}{k === 'a' || k === 'd' ? ', o trae la lista que ya tienes en otra página' : ''}.</p>
        <p class="acciones">
          <a class="boton" href={enlace(cat)}>Ver la tier list</a>
          {(k === 'a' || k === 'd') && <button class="boton suave" onClick={() => (cuentasAbiertas.value = true)}>Traer mi lista</button>}
        </p>
      </Vacio>
    );
  return (
    <>
      <div class="filtros">
        <div class="segmentos" role="group" aria-label="Mi lista">
          {estados.map((x) => (
            <button key={x} aria-pressed={modo === x} onClick={() => elegir(x)}>
              {nombre(x)} <span class="cuenta">{de(x).length}</span>
            </button>
          ))}
          <button aria-pressed={modo === 'notas'} onClick={() => elegir('notas')}>Mi tier list</button>
        </div>
        {permiso.value === 'default' && (
          <button class="boton suave" onClick={pedirPermiso}>
            <Icono n="campana" />
            Avisarme de episodios nuevos
          </button>
        )}
      </div>
      {!visibles.length ? (
        <Vacio titulo={modo === 'notas' ? 'Todavía no has puesto notas' : `Nada en "${nombre(modo as EstadoLista)}"`}>
          {modo === 'notas' && <p>Abre un título de tu lista y ponle una nota del 1 al 10: aquí se arma tu propia tier list.</p>}
        </Vacio>
      ) : modo === 'notas' ? (
        <MisTiers l={visibles} />
      ) : (
        <ul class="milista">
          {visibles.map((e) => <Fila key={e.clave} e={e} />)}
        </ul>
      )}
      {enModo.length > visibles.length && (
        <p class="seguir">
          <button class="boton suave" onClick={() => (cuantos.value += 120)}>Ver más ({enModo.length - visibles.length})</button>
        </p>
      )}
    </>
  );
}
const partir = (l: number[]) => Array.from({ length: Math.ceil(l.length / 50) }, (_, i) => l.slice(i * 50, i * 50 + 50)).slice(0, 6);

function Fila({ e }: { e: Entrada }) {
  const t = deEntrada(e);
  const s = minuto.value;
  const nuevos = sinVer(e, titulos.value.get(e.clave));
  const total = t.eps ?? e.eps;
  // Las series sin final anunciado miden el avance contra lo que ya salió.
  const escala = total ?? t.emi;
  return (
    <li>
      <a class="quien" href={enlaceTitulo(t)}>
        <img src={t.img} alt="" loading="lazy" width="60" height="85" />
        <span>
          <b>{t.t}</b>
          <span>
            {t.est === 'emision'
              ? t.prox && t.prox.at > s ? `${epCorto(t.prox)} en ${falta(t.prox.at, s)}` : 'En emisión, sin fecha para el próximo'
              : t.est === 'proximo' ? (t.prox && t.prox.at > s ? `Se estrena en ${falta(t.prox.at, s)}` : 'Por estrenar')
              : t.k === 'p' ? t.ini?.slice(0, 4) : t.est === 'completo' ? 'Completo' : t.k === 's' ? 'Entre temporadas' : 'En pausa'}
          </span>
          {nuevos > 0 && <span class="nuevos">{cuenta(nuevos, 'episodio sin ver', 'episodios sin ver')}</span>}
        </span>
      </a>
      {t.k !== 'p' && <div class="paso">
        <div class="barra">
          {t.emi && escala ? <i class="salidos" style={{ width: `${(t.emi / escala) * 100}%` }} /> : null}
          <i style={{ width: `${escala ? Math.min(100, (e.progreso / escala) * 100) : 0}%` }} />
        </div>
        <span>{e.progreso} de {total ?? (t.emi ? `${t.emi} emitidos` : '?')}</span>
        <button class="redondo" aria-label={`Quitar un episodio visto de ${t.t}`} disabled={e.progreso === 0} onClick={() => anotar(t, { progreso: e.progreso - 1 })}>
          <Icono n="menos" />
        </button>
        <button class="redondo lleno" aria-label={`Sumar un episodio visto de ${t.t}`} disabled={!!total && e.progreso >= total} onClick={() => anotar(t, { progreso: e.progreso + 1 })}>
          <Icono n="mas" />
        </button>
      </div>}
    </li>
  );
}

function MisTiers({ l }: { l: Entrada[] }) {
  const filas: [Tier, string][] = [['S', '9 y 10'], ['A', '8'], ['B', '7'], ['C', '5 y 6'], ['D', '4 o menos']];
  return (
    <div class="tiers">
      {filas.map(([g, n]) => {
        const x = l.filter((e) => tierDeNota(e.nota) === g).sort((a, b) => b.nota - a.nota);
        return (
          <section class={`tier t${g}`} key={g}>
            <header>
              <h2>{g}</h2>
              <p>Notas de {n}</p>
              <p>{cuenta(x.length, 'título', 'títulos')}</p>
            </header>
            <div class="fila">{x.map((e) => <Poster key={e.clave} t={deEntrada(e)} />)}</div>
          </section>
        );
      })}
    </div>
  );
}
