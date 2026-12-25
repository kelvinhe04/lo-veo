// La barra de desplazamiento es un mapa de la tier list: la pista enseña hasta dónde llega cada tier
// y el tirador toma el color del que se está viendo.

const COLOR: Record<string, string> = { tS: '--s', tA: '--a', tB: '--b', tC: '--c', tD: '--d' };

function pintar(): void {
  const raiz = document.documentElement;
  const alto = raiz.scrollHeight;
  const tramos: string[] = [];
  let actual = '';
  for (const s of document.querySelectorAll<HTMLElement>('main > .tiers > .tier')) {
    const c = COLOR[[...s.classList].find((x) => x in COLOR) ?? ''];
    if (!c) continue;
    const arriba = s.offsetTop;
    const abajo = arriba + s.offsetHeight;
    // Un hueco entre tramos deja ver dónde cambia el tier.
    tramos.push(`transparent ${pct(arriba, alto)}`, `var(${c}) ${pct(arriba, alto)}`, `var(${c}) ${pct(abajo - alto * 0.004, alto)}`, `transparent ${pct(abajo - alto * 0.004, alto)}`);
    if (arriba <= scrollY + innerHeight * 0.45) actual = c;
  }
  const pista = tramos.length ? `linear-gradient(${tramos.join(',')})` : 'none';
  if (raiz.style.getPropertyValue('--pista') !== pista) raiz.style.setProperty('--pista', pista);
  const calor = `var(${actual || '--s'})`;
  if (raiz.style.getPropertyValue('--calor') !== calor) raiz.style.setProperty('--calor', calor);
}

export function iniciarPista(): void {
  let pedido = 0;
  const pedir = () => {
    pedido ||= requestAnimationFrame(() => {
      pedido = 0;
      pintar();
    });
  };
  addEventListener('scroll', pedir, { passive: true });
  addEventListener('resize', pedir);
  new ResizeObserver(pedir).observe(document.body);
  new MutationObserver(pedir).observe(document.getElementById('app')!, { childList: true, subtree: true });
}
const pct = (y: number, alto: number) => `${((y / alto) * 100).toFixed(2)}%`;
