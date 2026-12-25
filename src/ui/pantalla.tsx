import { signal, useSignal, useSignalEffect } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { cuentasAbiertas, guardarLocal, leerLocal, ruta } from '../estado';
import type { Titulo } from '../tipos';
import { Icono } from './piezas';

const YT = 'https://www.youtube-nocookie.com';

/** Videos que YouTube no quiso reproducir aquí: la portada vuelve a la imagen. */
export const rotos = signal<ReadonlySet<string>>(new Set());

// Quien pide menos movimiento o gastar menos datos decide cuándo empieza. Si alguien lo pausa, se recuerda.
const calma = matchMedia('(prefers-reduced-motion: reduce)').matches || !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
const automatico = signal(leerLocal('trailer', !calma));
const conSonido = signal(false);

/**
 * El tráiler de la sugerencia. YouTube no permite poner nada encima de su reproductor ni arrancarlo donde no se ve:
 * por eso va al lado del título, con los botones debajo, y solo corre mientras la pantalla está a la vista.
 */
export function Pantalla({ video, t }: { video: string; t: Titulo }) {
  const tela = useRef<HTMLDivElement>(null);
  const marco = useRef<HTMLIFrameElement>(null);
  const aLaVista = useSignal(false);
  const encendida = useSignal(false);
  const lista = useSignal(false);
  const corre = useSignal(false);
  // La persona lo pausó tocando el propio video: no hay que volver a arrancarlo al regresar.
  const aMano = useRef(false);
  const pedida = useRef(false);

  const orden = (func: string, ...args: unknown[]) => marco.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), YT);
  const andar = (si: boolean) => {
    pedida.current = !si;
    orden(si ? 'playVideo' : 'pauseVideo');
  };

  useEffect(() => {
    const o = new IntersectionObserver(([e]) => (aLaVista.value = e.intersectionRatio >= 0.5), { threshold: [0, 0.5, 1] });
    o.observe(tela.current!);
    const visible = () => (document.hidden ? andar(false) : aLaVista.value && automatico.value && !aMano.current && andar(true));
    document.addEventListener('visibilitychange', visible);

    const oir = (e: MessageEvent) => {
      if (e.origin !== YT || e.source !== marco.current?.contentWindow) return;
      const m = JSON.parse(e.data);
      if (!lista.value) {
        lista.value = true;
        orden('addEventListener', 'onError');
        if (conSonido.value) orden('unMute');
      }
      if (m.event === 'onError') rotos.value = new Set([...rotos.value, video]);
      const estado = m.info?.playerState;
      if (typeof estado !== 'number') return;
      // 1 corre, 2 pausado, 3 cargando.
      corre.value = estado === 1 || estado === 3;
      if (estado === 1) aMano.current = pedida.current = false;
      if (estado === 2 && !pedida.current) aMano.current = true;
    };
    addEventListener('message', oir);
    return () => {
      o.disconnect();
      document.removeEventListener('visibilitychange', visible);
      removeEventListener('message', oir);
    };
  }, []);

  useSignalEffect(() => {
    // Detrás de una ficha abierta tampoco se ve.
    const debe = aLaVista.value && ruta.value.abierto === null && !ruta.value.slug && !cuentasAbiertas.value && automatico.value;
    if (!encendida.peek()) {
      if (debe) encendida.value = true;
    } else if (!debe) andar(false);
    else if (!aMano.current) andar(true);
  });

  // El reproductor empieza a contar lo que hace cuando se le saluda, y no avisa cuándo está listo para oír.
  useEffect(() => {
    if (!encendida.value || lista.value) return;
    const r = setInterval(() => marco.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), YT), 250);
    return () => clearInterval(r);
  }, [encendida.value, lista.value]);

  const opciones = `autoplay=1&mute=1&controls=0&playsinline=1&rel=0&iv_load_policy=3&cc_lang_pref=es&disablekb=1&hl=es&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`;
  const u = video.length === 11 ? `${YT}/embed/${video}?loop=1&playlist=${video}&${opciones}` : `${YT}/embed/videoseries?list=${video}&start=100&${opciones}`;
  const alternar = () => {
    const si = !corre.value;
    automatico.value = si;
    guardarLocal('trailer', si);
    aMano.current = false;
    if (encendida.value) andar(si);
    else if (si) encendida.value = true;
  };
  return (
    <div class="funcion">
      <div class="tela" ref={tela}>
        <img src={t.fondo} alt="" />
        {encendida.value && <iframe ref={marco} class={lista.value ? 'lista' : ''} src={u} title={`Tráiler de ${t.t}`} allow="autoplay; encrypted-media; picture-in-picture" tabIndex={-1} />}
      </div>
      <p class="mandos">
        <button class="enlace" onClick={alternar}><Icono n={corre.value ? 'pausa' : 'ver'} />{corre.value ? 'Pausar' : 'Reproducir tráiler'}</button>
        {encendida.value && (
          <button class="enlace" aria-pressed={conSonido.value} onClick={() => orden((conSonido.value = !conSonido.value) ? 'unMute' : 'mute')}>
            <Icono n={conSonido.value ? 'sonido' : 'mudo'} />{conSonido.value ? 'Quitar sonido' : 'Poner sonido'}
          </button>
        )}
      </p>
    </div>
  );
}
