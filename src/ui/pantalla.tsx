import { computed, signal, useSignal, useSignalEffect } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { cuentasAbiertas, guardarLocal, leerLocal, ruta } from '../estado';
import type { Titulo } from '../tipos';
import { Icono } from './piezas';

const YT = 'https://www.youtube-nocookie.com';
/** Lo que tarda YouTube en esconder su título y sus botones cada vez que un video arranca. */
const ASOMO = 4500;

/** Videos que YouTube no quiso reproducir aquí: la portada se queda con la imagen. */
export const rotos = signal<ReadonlySet<string>>(new Set());
/** Si alguno ya corrió: entonces YouTube funciona en esta red, y los que fallen son casos sueltos. */
export const alguno = signal(false);

// Quien pide menos movimiento o gastar menos datos decide cuándo empieza. Si alguien lo pausa, se recuerda.
const calma = matchMedia('(prefers-reduced-motion: reduce)').matches || !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
const automatico = signal(leerLocal('trailer', !calma));

// El tráiler suena siempre que el navegador lo deje. Casi todos esperan a que la persona toque la página, y si se enciende
// antes detienen el video: por eso primero se prueba con un audio vacío, y si no se puede, suena con el primer clic o tecla.
const conSonido = signal(true);
const permitido = signal(false);
const suena = computed(() => conSonido.value && permitido.value);
const SILENCIO = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
const GESTOS = ['pointerup', 'keydown', 'click'] as const;
function alTocar(e: Event): void {
  // Algunas teclas, como Escape, no cuentan como permiso. El botón de sonido se encarga de sí mismo.
  if (navigator.userActivation?.hasBeenActive === false || (e.target as Element | null)?.closest?.('.sonido')) return;
  dejarSonar();
}
function dejarSonar(): void {
  permitido.value = true;
  for (const g of GESTOS) removeEventListener(g, alTocar, true);
}
function esperarToque(): void {
  permitido.value = false;
  for (const g of GESTOS) addEventListener(g, alTocar, true);
}
esperarToque();
void new Audio(SILENCIO).play().then(dejarSonar, () => {});
const TACTIL = matchMedia('(pointer: coarse)').matches;
/** Si el tráiler se está viendo ahora mismo. */
const seVe = signal(false);

/** Qué parte del cuadro es imagen, a lo ancho y a lo alto: muchos tráilers traen franjas negras grabadas. */
async function sinFranjas(id: string): Promise<[number, number]> {
  const W = 160;
  const H = 90;
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d', { willReadFrequently: true })!;
  let lados = W;
  let altos = H;
  // YouTube guarda tres cuadros de cada video. Uno oscuro parece tener más franja de la que hay: vale la menor.
  for (const n of [1, 2, 3]) {
    const i = new Image();
    i.crossOrigin = 'anonymous';
    i.src = `https://i.ytimg.com/vi/${id}/mq${n}.jpg`;
    await i.decode();
    c.drawImage(i, 0, 0, W, H);
    const p = c.getImageData(0, 0, W, H).data;
    const hay = (x: number, y: number) => p[(y * W + x) * 4] + p[(y * W + x) * 4 + 1] + p[(y * W + x) * 4 + 2] > 84;
    const fila = (y: number) => { for (let x = 0; x < W; x++) if (hay(x, y)) return true; return false; };
    const columna = (x: number) => { for (let y = 0; y < H; y++) if (hay(x, y)) return true; return false; };
    let a = 0;
    while (a < H / 4 && !fila(a) && !fila(H - 1 - a)) a++;
    let l = 0;
    while (l < W / 4 && !columna(l) && !columna(W - 1 - l)) l++;
    altos = Math.min(altos, a);
    lados = Math.min(lados, l);
  }
  // Una fila de más por el borde borroso.
  const parte = (franja: number, total: number) => (franja ? 1 - (2 * (franja + 1)) / total : 1);
  return [parte(lados, W), parte(altos, H)];
}

/**
 * El tráiler de la sugerencia, detrás del título. Se asoma cuando YouTube ya escondió sus botones y vuelve la imagen
 * mientras está detenido. Solo corre con la portada a la vista.
 */
export function Pantalla({ video, t, alTerminar }: { video: string; t: Titulo; alTerminar: () => void }) {
  const escena = useRef<HTMLDivElement>(null);
  const marco = useRef<HTMLIFrameElement>(null);
  const aLaVista = useSignal(false);
  const encendida = useSignal(false);
  const oye = useSignal(false);
  const corre = useSignal(false);
  const asoma = useSignal(false);
  const debe = useSignal(false);
  /** Cuándo se encendió el sonido por última vez. */
  const encendido = useRef(0);
  const cuadro = useSignal<[number, number]>([1, 1]);
  const fin = useRef(alTerminar);
  fin.current = alTerminar;

  const orden = (func: string, ...args: unknown[]) => marco.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), YT);
  const andar = (si: boolean) => {
    // Nada suena mientras no se ve: el sonido vuelve cuando el video se asoma.
    if (!asoma.peek()) orden('mute');
    orden(si ? 'playVideo' : 'pauseVideo');
  };
  const ponerSonido = () => {
    if (suena.peek()) encendido.current = Date.now();
    orden(suena.peek() ? 'unMute' : 'mute');
  };

  useEffect(() => {
    const o = new IntersectionObserver(([e]) => (aLaVista.value = e.intersectionRatio >= 0.5), { threshold: [0, 0.5, 1] });
    o.observe(escena.current!);
    const alCambiar = () => (document.hidden ? andar(false) : aLaVista.value && automatico.value && andar(true));
    document.addEventListener('visibilitychange', alCambiar);

    let medido = '';
    const medir = (id?: string) => {
      if (!id || id === medido) return;
      medido = id;
      void sinFranjas(id).then((r) => (cuadro.value = r)).catch(() => {});
    };
    if (video.length === 11) medir(video);

    let reloj = 0;
    let duracion = 0;
    let visto = false;
    let termino = false;
    const terminar = () => {
      if (!termino) fin.current();
      termino = true;
    };
    // Corre escondido y mudo mientras YouTube quita sus botones, y el sonido entra a la vez que la imagen. No conviene
    // devolverlo al inicio al asomarse: cada salto vuelve a sacar los botones.
    const asomar = () => {
      clearTimeout(reloj);
      asoma.value = false;
      orden('mute');
      reloj = window.setTimeout(() => {
        if (!corre.value) return;
        ponerSonido();
        asoma.value = visto = true;
      }, ASOMO);
    };
    const oir = (e: MessageEvent) => {
      if (e.origin !== YT || e.source !== marco.current?.contentWindow) return;
      const m = JSON.parse(e.data);
      if (!oye.value) {
        oye.value = true;
        orden('addEventListener', 'onError');
      }
      // El que falla después de haberse visto no está roto: se cuenta como terminado.
      if (m.event === 'onError' && visto) return terminar();
      if (m.event === 'onError') rotos.value = new Set([...rotos.value, video]);
      const i = m.info ?? {};
      medir(i.videoData?.video_id);
      duracion = i.duration || duracion;
      // Le toca al siguiente un poco antes del final: así no salen los videos que YouTube recomienda al terminar.
      // Solo cuenta si se está viendo, para no confundirlo con el final de un anuncio.
      if (asoma.value && (i.playerState === 0 || (duracion > 0 && i.currentTime > duracion - 1.5))) return terminar();
      if (typeof i.playerState !== 'number') return;
      // 1 corre, 2 pausado, 3 cargando.
      if (i.playerState === 1 && !corre.value) {
        corre.value = alguno.value = true;
        // Los subtítulos taparían el título de la página.
        orden('unloadModule', 'captions');
        asomar();
      } else if (i.playerState !== 1 && i.playerState !== 3) {
        corre.value = asoma.value = false;
        // Se detuvo por encender el sonido, no porque se lo pidieran: sigue mudo hasta que la persona toque la página.
        if (i.playerState === 2 && debe.value && Date.now() - encendido.current < 1500) {
          esperarToque();
          andar(true);
        }
      }
    };
    addEventListener('message', oir);
    return () => {
      o.disconnect();
      clearTimeout(reloj);
      document.removeEventListener('visibilitychange', alCambiar);
      removeEventListener('message', oir);
      seVe.value = false;
    };
  }, []);
  useSignalEffect(() => {
    seVe.value = asoma.value;
  });

  useSignalEffect(() => {
    // Detrás de una ficha abierta tampoco se ve.
    debe.value = aLaVista.value && ruta.value.abierto === null && !ruta.value.slug && !cuentasAbiertas.value && automatico.value;
    if (encendida.peek()) andar(debe.value);
    else if (debe.value) encendida.value = true;
  });
  useSignalEffect(() => {
    suena.value;
    if (asoma.peek()) ponerSonido();
  });

  // El reproductor cuenta lo que hace solo después de que se le saluda, y no avisa cuándo está listo para oír.
  useEffect(() => {
    if (!encendida.value || oye.value) return;
    const r = setInterval(() => marco.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), YT), 250);
    return () => clearInterval(r);
  }, [encendida.value, oye.value]);

  const opciones = `autoplay=1&mute=1&controls=0&playsinline=1&rel=0&iv_load_policy=3&disablekb=1&fs=0&hl=es&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`;
  const u = video.length === 11 ? `${YT}/embed/${video}?${opciones}` : `${YT}/embed/videoseries?list=${video}&start=100&${opciones}`;
  const [ancho, alto] = cuadro.value;
  return (
    <div class={`fondo-video${asoma.value ? ' asoma' : ''}`} ref={escena} style={{ '--ancho-util': ancho, '--alto-util': alto }}>
      {encendida.value && <iframe ref={marco} src={u} title={`Tráiler de ${t.t}`} allow="autoplay; encrypted-media" tabIndex={-1} />}
    </div>
  );
}

/** Los botones de la portada. Van aparte del video para seguir en su sitio cuando cambia de uno a otro. */
export function Mandos({ video, anterior, siguiente }: { video: boolean; anterior?: () => void; siguiente: () => void }) {
  const alternar = () => {
    automatico.value = !automatico.value;
    guardarLocal('trailer', automatico.value);
  };
  const sonar = () => {
    if (permitido.value) conSonido.value = !conSonido.value;
    else dejarSonar();
  };
  return (
    <p class="mandos">
      <button class="redondo" aria-label="Sugerencia anterior" title="Anterior" disabled={!anterior} onClick={anterior}><Icono n="izquierda" /></button>
      {video && <button class="redondo" aria-label={automatico.value ? 'Pausar tráiler' : 'Reproducir tráiler'} title={automatico.value ? 'Pausar' : 'Reproducir tráiler'} onClick={alternar}><Icono n={automatico.value ? 'pausa' : 'ver'} /></button>}
      <button class="redondo" aria-label="Sugerencia siguiente" title="Siguiente" onClick={siguiente}><Icono n="derecha" /></button>
      {video && automatico.value && (
        <button class="redondo sonido" aria-label={suena.value ? 'Quitar sonido' : 'Poner sonido'} title={suena.value ? 'Quitar sonido' : 'Poner sonido'} onClick={sonar}>
          <Icono n={suena.value ? 'sonido' : 'mudo'} />
        </button>
      )}
      {seVe.value && conSonido.value && !permitido.value && <span class="aviso-sonido">{TACTIL ? 'Toca la página para oírlo' : 'Haz clic en la página para oírlo'}</span>}
    </p>
  );
}
