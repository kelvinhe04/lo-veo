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

  const pintar = () => {
    pedido = 0;
    if (buscar) sobre = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-nota]') ?? null;
    buscar = false;
    if (!sobre?.isConnected || !punteroPropio.value) sobre = null;
    disco.classList.toggle('visible', !!sobre);
    if (!sobre) return;
    // Cerca del borde derecho o de abajo cambia de lado para no salirse.
    const dx = x > innerWidth - 130 ? -96 : 20;
    const dy = y > innerHeight - 90 ? -66 : 18;
    disco.style.transform = `translate(${x + dx}px, ${y + dy}px)`;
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
