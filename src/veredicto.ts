import { nota, tier, votos } from './puntaje';
import { cuenta, dec, diaCorto, duracionTotal, episodios, fechaTexto, finEstimado, minutos } from './texto';
import type { Titulo } from './tipos';

/** Respuesta corta a la pregunta de la página, con sus razones. */
export function veredicto(t: Titulo): { si: string; porque: string } {
  const g = tier(t);
  const razones: string[] = [];
  if (t.est === 'proximo') return { si: 'Todavía no se puede', porque: t.ini ? `Se estrena ${t.ini.length === 10 ? `el ${fechaTexto(t.ini)}` : `en ${fechaTexto(t.ini)}`}.` : 'Tiene anuncio, pero no fecha.' };
  const si = { S: 'Sí, de lo mejor que hay', A: 'Sí', B: 'Probablemente sí', C: 'Solo si te gusta el género', D: 'Hay mejores opciones', '-': 'Aún no se sabe' }[g];
  razones.push(g === '-' ? 'Tiene muy pocos votos para darle una nota' : `${cuenta(votos(t), 'persona le da', 'personas le dan')} un ${dec(nota(t)!)}`);
  if (t.drop != null && g !== '-') razones.push(t.drop < 4 ? 'casi nadie lo deja a medias' : t.drop > 12 ? `el ${dec(t.drop, 0)} % lo dejó a medias` : '');
  const total = duracionTotal(t);
  let segunda = '';
  if (t.est === 'completo') segunda = t.fmt === 'Película' ? (t.dur ? ` Dura ${minutos(t.dur)}.` : '') : t.eps ? ` Ya está completo: ${episodios(t)}${total ? `, unas ${total}` : ''}.` : ' Ya está completo.';
  else if (t.est === 'emision') {
    const fin = finEstimado(t);
    segunda = t.eps && t.emi != null ? ` Van ${t.emi} de ${t.eps} episodios${fin ? `; si no te gusta esperar, termina el ${diaCorto(fin)}` : ''}.` : ' Sigue en emisión.';
  }
  else if (t.est === 'pausa' && t.k === 's') segunda = ` Tiene ${t.nt ? cuenta(t.nt, 'temporada', 'temporadas') : 'varias temporadas'} y habrá más.`;
  return { si, porque: `${razones.filter(Boolean).join(' y ')}.${segunda}` };
}
