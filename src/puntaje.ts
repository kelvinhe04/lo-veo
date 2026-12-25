import type { Fuente, Tier, Titulo } from './tipos';

// En anime se combinan tres comunidades que califican con una escala parecida. En dramas manda
// MyDramaList: Bangumi y TVmaze tienen muy pocos votos o usan otra vara, así que solo se muestran.
const CUENTAN: Record<'a' | 'd', Fuente[]> = { a: ['al', 'kit', 'mal'], d: ['mdl'] };
const PREVIA = { a: { nota: 7, votos: 150 }, d: { nota: 7.5, votos: 60 } };
const MINIMO = { a: 60, d: 25 };

export const CORTES: Record<'a' | 'd', [Tier, number][]> = {
  a: [['S', 8.5], ['A', 8.1], ['B', 7.6], ['C', 7], ['D', 0]],
  d: [['S', 8.6], ['A', 8.2], ['B', 7.8], ['C', 7.3], ['D', 0]],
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
