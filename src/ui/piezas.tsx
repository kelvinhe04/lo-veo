import type { ComponentChildren } from 'preact';
import { recientes, ultimaLectura, sinConexion, cambios } from '../datos';
import { claveDe, enlaceTitulo, esGratis, generado, minuto, pais, PAISES_VER, ruta, segundo, completoAqui } from '../estado';
import { lista, sinVer } from '../lista';
import { nota, tier } from '../puntaje';
import { cuenta, dec, diaCorto, epCorto, falta, minutos } from '../texto';
import type { Titulo } from '../tipos';

export function Icono({ n }: { n: 'buscar' | 'cerrar' | 'listo' | 'mas' | 'menos' | 'sol' | 'luna' | 'auto' | 'campana' | 'calendario' | 'fuera' | 'ver' | 'otra' | 'pausa' | 'sonido' | 'mudo' | 'izquierda' | 'derecha' }) {
  const d = {
    buscar: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM15.5 15.5 21 21',
    cerrar: 'M5 5l14 14M19 5 5 19',
    listo: 'M4 12.5 9.5 18 20 6.5',
    mas: 'M12 5v14M5 12h14',
    menos: 'M5 12h14',
    sol: 'M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9ZM12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M5 5l1.7 1.7M17.3 17.3 19 19M19 5l-1.7 1.7M6.7 17.3 5 19',
    luna: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z',
    auto: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 3v18M12 7l6 2M12 12h8.5M12 17l5.5 1',
    campana: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15ZM10 21h4',
    calendario: 'M4 6h16v14H4ZM4 10.5h16M8 3v4M16 3v4',
    fuera: 'M9 5H5v14h14v-4M13 4h7v7M20 4l-9 9',
    ver: 'M7 4.5 19.5 12 7 19.500Z',
    pausa: 'M8 5v14M16 5v14',
    sonido: 'M4 9.500h3.500L12 5.500v13l-4.500-4H4ZM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11',
    mudo: 'M4 9.500h3.500L12 5.500v13l-4.500-4H4ZM16 9.500l5 5M21 9.500l-5 5',
    // Estas dos son de Lucide.
    izquierda: 'm15 18-6-6 6-6',
    derecha: 'm9 18 6-6-6-6',
    otra: 'M4 7h3.500l9 10H20M4 17h3.500l2.500-2.800M13.500 9.800 16.500 7H20M17.500 4.500 20 7l-2.500 2.500M17.500 14.500 20 17l-2.500 2.500',
  }[n];
  return (
    <svg class={`icono i-${n}`} viewBox="0 0 24 24" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** La franja del póster: lo primero que se quiere saber es si está completo o cuándo sale lo que sigue. */
export function Franja({ t }: { t: Titulo }) {
  const s = minuto.value;
  if (t.k === 'p' && t.est === 'completo') return <span class="franja completo">{[t.ini?.slice(0, 4), t.dur && minutos(t.dur)].filter(Boolean).join(', ')}</span>;
  if (t.est === 'completo')
    return (
      <span class="franja completo">
        <Icono n="listo" />
        Completo
      </span>
    );
  if (t.est === 'cancelado') return <span class="franja otro">Cancelado</span>;
  if (t.est === 'pausa') return <span class="franja otro">En pausa</span>;
  if (t.prox && t.prox.at > s) {
    return (
      <span class={`franja ${t.est}`}>
        {t.est === 'proximo' && t.prox.ep === 1 ? 'Estreno' : epCorto(t.prox)} en {falta(t.prox.at, s)}
      </span>
    );
  }
  if (t.est === 'proximo') {
    // "2026" a secas, cuando el año ya se acaba, no dice nada útil.
    const vago = !t.ini || (t.ini.length === 4 && t.ini === new Date((s + 60 * 86400) * 1000 - 365 * 864e5).toISOString().slice(0, 4));
    return <span class="franja proximo">{vago ? 'Sin fecha' : t.ini!.length > 4 ? `Sale ${mesCorto(t.ini!)}` : `Sale en ${t.ini}`}</span>;
  }
  return <span class="franja emision">En emisión</span>;
}
function mesCorto(f: string): string {
  const [a, m, d] = f.split('-').map(Number);
  if (d) return diaCorto(Date.UTC(a, m - 1, d, 12) / 1000);
  return new Intl.DateTimeFormat('es-419', { month: 'short', year: 'numeric' }).format(new Date(a, m - 1, 1));
}

export function Nota({ t }: { t: Titulo }) {
  const n = nota(t);
  return n === null ? <span class="nota sin">Sin nota</span> : <span class={`nota t${tier(t)}`}>{dec(n)}</span>;
}

export function Poster({ t, ancho = 150 }: { t: Titulo; ancho?: number }) {
  const clave = claveDe(t);
  const e = lista.value[clave];
  const nuevos = e ? sinVer(e, t) : 0;
  const total = t.eps ?? t.emi;
  const n = nota(t);
  const g = tier(t);
  const gratis = esGratis(clave);
  return (
    <a
      class={`poster${recientes.value.has(clave) ? ' cambio' : ''}`} href={enlaceTitulo(t)} data-clave={clave}
      data-nota={n === null ? undefined : dec(n)} data-tier={g === '-' ? undefined : g}
    >
      <span class="marco">
        <img src={t.img} alt="" loading="lazy" width={ancho} height={Math.round(ancho * 1.42)} onError={(e) => e.currentTarget.classList.add('rota')} />
        {gratis && (
          <span class={`gratis${completoAqui(clave) ? ' aqui' : ''}`} title={completoAqui(clave) ? 'Se ve gratis aquí mismo' : `Gratis en ${PAISES_VER[pais.value]}`}>
            <Icono n="ver" />
          </span>
        )}
        {nuevos > 0 && <span class="pendientes" title={cuenta(nuevos, 'episodio sin ver', 'episodios sin ver')}>{nuevos}</span>}
        <Franja t={t} />
        {e && total ? <span class="avance" style={{ width: `${Math.min(100, (e.progreso / total) * 100)}%` }} /> : null}
      </span>
      <span class="titulo">{t.t}</span>
      <span class="datos">
        <Nota t={t} />
        {t.k === 'p' ? null : t.fmt === 'Película' ? <span>Película</span> : t.k === 's' && t.nt ? <span>{cuenta(t.nt, 'temp.', 'temp.')}</span> : (t.eps ?? t.emi) ? <span>{cuenta((t.eps ?? t.emi)!, 'ep', 'eps')}</span> : null}
      </span>
    </a>
  );
}

/** Dice en palabras cuándo se leyó por última vez y qué se movió. */
export function EnVivo() {
  const { cat } = ruta.value;
  const c = cambios.value[0];
  // IMDb publica sus votos una vez al día: aquí no hay nada que leer cada minuto.
  if (cat === 'peliculas' || cat === 'series')
    return generado.value[cat] ? <p class="vivo">Votos de IMDb al día, {diaCorto(generado.value[cat])}</p> : <p class="vivo" />;
  const hace = ultimaLectura.value ? Math.max(0, segundo.value - Math.floor(ultimaLectura.value / 1000)) : null;
  if (sinConexion.value) return <p class="vivo cortado">Sin respuesta de la fuente. Reintento en un momento.</p>;
  return (
    <p class="vivo" aria-live="off">
      <span class="punto" key={ultimaLectura.value} />
      {c ? (
        <>
          <strong>{c.t}</strong> {c.votos > 0 ? '+' : '−'}
          {cuenta(Math.abs(c.votos), 'voto', 'votos')}
        </>
      ) : hace === null ? (
        'Conectando con los votos en vivo'
      ) : (
        `Votos leídos hace ${hace < 60 ? `${hace} s` : `${Math.floor(hace / 60)} min`}`
      )}
    </p>
  );
}

export function Vacio({ titulo, children }: { titulo: string; children?: ComponentChildren }) {
  return (
    <div class="vacio">
      <h2>{titulo}</h2>
      {children}
    </div>
  );
}
