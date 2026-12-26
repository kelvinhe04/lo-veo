// Sobre un póster, el puntero lleva la nota y el tier al lado, para comparar sin abrir nada.
import { signal } from '@preact/signals';
import { guardarLocal, leerLocal } from './estado';

/** Si se usa el puntero de la página o el normal del sistema. */
export const punteroPropio = signal(leerLocal('puntero', true));
export function cambiarPuntero(): void {
  punteroPropio.value = !punteroPropio.value;
  guardarLocal('puntero', punteroPropio.value);
  marcar();
}
const marcar = () => (document.documentElement.dataset.puntero = punteroPropio.value ? 'propio' : 'normal');

export function iniciarPuntero(): void {
  marcar();
  // Sin ratón no hay nada que acompañar.
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  const disco = document.createElement('div');
  disco.className = 'disco';
  disco.setAttribute('aria-hidden', 'true');
  const letra = document.createElement('b');
  const nota = document.createElement('span');
  disco.append(letra, nota);
  document.body.append(disco);
  let x = 0;
  let y = 0;
  let pedido = 0;
  let sobre: HTMLElement | null = null;
  let dentro = false;
  let buscar = false;
  // Distancia entre el puntero y la etiqueta.
  let dx = 20;
  let dy = 18;
  let adios = 0;
  const visible = () => disco.classList.contains('visible');
  const apagar = () => {
    clearTimeout(adios);
    adios = 0;
    disco.classList.remove('visible');
  };

  const pintar = () => {
    pedido = 0;
    if (buscar) sobre = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-nota]') ?? null;
    buscar = false;
    if (!sobre?.isConnected || !punteroPropio.value) sobre = null;
    // Cerca del borde derecho o de abajo se pasa al otro lado para no salirse, deslizándose.
    const haciaX = x > innerWidth - 130 ? -96 : 20;
    const haciaY = y > innerHeight - 90 ? -66 : 18;
    const paso = visible() ? 0.28 : 1;
    dx += (haciaX - dx) * paso;
    dy += (haciaY - dy) * paso;
    if (Math.abs(haciaX - dx) + Math.abs(haciaY - dy) > 0.5) pedir();
    // Con translate y no con transform: así, al encogerse, se queda junto al puntero.
    disco.style.translate = `${x + dx}px ${y + dy}px`;
    if (!sobre) {
      if (!dentro || !punteroPropio.value) apagar();
      // Entre un póster y el siguiente hay un espacio: espera un momento por si llega a otro.
      else if (visible()) adios ||= window.setTimeout(apagar, 140);
      return;
    }
    clearTimeout(adios);
    adios = 0;
    disco.classList.add('visible');
    const { tier = '', nota: n = '' } = sobre.dataset;
    disco.dataset.t = tier;
    letra.textContent = tier;
    nota.textContent = n;
  };
  const pedir = () => (pedido ||= requestAnimationFrame(pintar));
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    dentro = true;
    x = e.clientX;
    y = e.clientY;
    sobre = (e.target as Element).closest?.<HTMLElement>('[data-nota]') ?? null;
    pedir();
  }, { passive: true });
  // Al desplazarse cambia lo que queda debajo sin que el ratón se mueva.
  addEventListener('scroll', () => {
    if (!dentro) return;
    buscar = true;
    pedir();
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => {
    dentro = false;
    sobre = null;
    pedir();
  });
}
