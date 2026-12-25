import type { Fuente, K, Tier, Titulo } from './tipos';

// En anime se combinan tres comunidades que califican con una escala parecida. En las demás manda la más
// grande (MyDramaList o IMDb): las otras tienen pocos votos, no los publican o usan otra vara, y solo se muestran.
const CUENTAN: Record<K, Fuente[]> = { a: ['al', 'kit', 'mal'], d: ['mdl'], p: ['imdb'], s: ['imdb'] };
const PREVIA: Record<K, { nota: number; votos: number }> = {
  a: { nota: 7, votos: 150 }, d: { nota: 7.5, votos: 60 }, p: { nota: 6.8, votos: 3000 }, s: { nota: 7.4, votos: 1500 },
};
export const MINIMO: Record<K, number> = { a: 60, d: 25, p: 800, s: 500 };
/** La página de la que se guarda una foto diaria de votos. */
export const PRINCIPAL: Record<K, Fuente> = { a: 'al', d: 'mdl', p: 'imdb', s: 'imdb' };

export const CORTES: Record<K, [Tier, number][]> = {
  a: [['S', 8.5], ['A', 8.1], ['B', 7.6], ['C', 7], ['D', 0]],
  d: [['S', 8.6], ['A', 8.2], ['B', 7.8], ['C', 7.3], ['D', 0]],
  p: [['S', 8.4], ['A', 8], ['B', 7.4], ['C', 6.6], ['D', 0]],
  s: [['S', 8.8], ['A', 8.4], ['B', 7.9], ['C', 7.2], ['D', 0]],
};

export const votos = (t: Titulo) => CUENTAN[t.k].reduce((s, f) => s + (t.src[f]?.[1] ?? 0), 0);

/**
 * Nota de 0 a 10. Cada página pesa según la raíz de sus votos y el resultado se acerca al promedio
 * general cuando hay pocos: un 10 con 30 votos no le gana a un 9 con 100 mil.
 */
export function nota(t: Titulo): number | null {
  const v = votos(t);
  if (v < MINIMO[t.k]) return null;
  let suma = 0;
  let peso = 0;
  for (const f of CUENTAN[t.k]) {
    const s = t.src[f];
    if (!s || s[1] < 20) continue;
    const p = Math.sqrt(s[1]);
    suma += s[0] * p;
    peso += p;
  }
  if (!peso) return null;
  const previa = PREVIA[t.k];
  return ((suma / peso) * v + previa.nota * previa.votos) / (v + previa.votos);
}

export function tier(t: Titulo): Tier {
  const n = nota(t);
  return n === null ? '-' : CORTES[t.k].find(([, min]) => n >= min)![0];
}
export const tierDeNota = (n: number): Tier => (n >= 9 ? 'S' : n >= 8 ? 'A' : n >= 7 ? 'B' : n >= 5 ? 'C' : 'D');
