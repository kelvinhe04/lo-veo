import type { Proximo, Titulo } from './tipos';

export const LOCAL = 'es-419';
export const nf = new Intl.NumberFormat(LOCAL);

export const cuenta = (n: number, uno: string, varios: string) => `${nf.format(n)} ${n === 1 ? uno : varios}`;

/** 301843 -> "302 mil" */
export function corto(n: number): string {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)} M`;
  if (n >= 1e4) return `${Math.round(n / 1e3)} mil`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)} mil`;
  return String(n);
}
export const dec = (n: number, d = 1) => n.toFixed(d);

/** Falta para un instante, en una sola unidad: "3 d", "4 h", "12 min". */
export function falta(at: number, ahora: number): string {
  const s = at - ahora;
  if (s <= 0) return 'ahora';
  if (s >= 86400) return `${Math.floor(s / 86400)} d`;
  if (s >= 3600) return `${Math.floor(s / 3600)} h`;
  return `${Math.max(1, Math.ceil(s / 60))} min`;
}
const dos = (n: number) => String(n).padStart(2, '0');
/** "2 d 06:14:09" */
export function cuentaAtras(at: number, ahora: number): string {
  const s = Math.max(0, at - ahora);
  const d = Math.floor(s / 86400);
  const reloj = `${dos(Math.floor((s % 86400) / 3600))}:${dos(Math.floor((s % 3600) / 60))}:${dos(s % 60)}`;
  return d ? `${d} d ${reloj}` : reloj;
}

const fDia = new Intl.DateTimeFormat(LOCAL, { weekday: 'long', day: 'numeric', month: 'long' });
const fCorta = new Intl.DateTimeFormat(LOCAL, { day: 'numeric', month: 'short' });
const fLarga = new Intl.DateTimeFormat(LOCAL, { day: 'numeric', month: 'long', year: 'numeric' });
const fHora = new Intl.DateTimeFormat(LOCAL, { hour: 'numeric', minute: '2-digit' });
export const dia = (at: number) => fDia.format(at * 1000);
export const diaCorto = (at: number) => fCorta.format(at * 1000).replace('.', '');
export const hora = (at: number) => fHora.format(at * 1000);

/** Fecha guardada como "2026", "2026-12" o "2026-12-23". */
export function fechaTexto(f: string | null | undefined): string | null {
  if (!f) return null;
  const [a, m, d] = f.split('-').map(Number);
  if (!m) return String(a);
  const x = new Date(a, m - 1, d || 1);
  return d ? fLarga.format(x) : new Intl.DateTimeFormat(LOCAL, { month: 'long', year: 'numeric' }).format(x);
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const unir = (l: string[]) => (l.length < 2 ? (l[0] ?? '') : `${l.slice(0, -1).join(', ')} y ${l.at(-1)}`);

/** Cada cuánto sale un episodio, en palabras. */
export function ritmo(t: Titulo): string | null {
  const c = t.cad;
  if (t.k === 's' && c?.dias) return t.est === 'emision' ? `Sale los ${unir(c.dias.map((d) => DIAS[d] + (DIAS[d].endsWith('s') ? '' : 's')))}${t.net ? ` en ${t.net}` : ''}` : null;
  if (!c) return t.k === 'a' && t.prox && t.fmt === 'Serie' && t.eps === t.prox.ep ? 'Es el último episodio' : null;
  if (c.cada) return c.cada === 7 ? 'Sale un episodio por semana' : c.cada === 1 ? 'Sale un episodio cada día' : `Sale un episodio cada ${c.cada} días`;
  if (c.eps && c.dias) {
    // Los días son los de China: allá el estreno puede caer un día después que aquí.
    const cuando = c.dias.length === 7 ? 'todos los días' : `los ${unir(c.dias.map((d) => DIAS[d] + (DIAS[d].endsWith('s') ? '' : 's')))} de China`;
    return c.eps === 1 ? `Sale un episodio por semana, ${cuando}` : `Salen ${c.eps} episodios por semana, ${cuando}`;
  }
  return null;
}

/** Cuándo terminaría si mantiene el ritmo. */
export function finEstimado(t: Titulo): number | null {
  if (t.est !== 'emision' || !t.prox || !t.eps) return null;
  const quedan = t.eps - (t.prox.hasta ?? t.prox.ep);
  if (quedan <= 0) return t.prox.at;
  if (t.fin && t.fin.length === 10) return Date.parse(`${t.fin}T12:00:00Z`) / 1000;
  if (t.cad?.cada) return t.prox.at + quedan * t.cad.cada * 86400;
  if (t.cad?.eps) return t.prox.at + Math.ceil((quedan / t.cad.eps) * 7) * 86400;
  return null;
}

export function duracionTotal(t: Titulo): string | null {
  if (!t.eps || !t.dur) return null;
  const m = t.eps * t.dur;
  return m >= 90 ? `${nf.format(Math.round(m / 60))} h` : `${m} min`;
}
export const episodios = (t: Titulo) => (t.fmt === 'Película' ? 'Película' : t.eps ? cuenta(t.eps, 'episodio', 'episodios') : null);
export const nombreEp = (p: Proximo) => (p.hasta ? `${p.ep} al ${p.hasta}` : String(p.ep)) + (p.temp ? ` de la temporada ${p.temp}` : '');
/** "Ep 5", "Ep 5-6" o "T2 E5". */
export const epCorto = (p: Proximo) => `${p.temp ? `T${p.temp} E` : 'Ep '}${p.hasta ? `${p.ep}-${p.hasta}` : p.ep}`;
/** 139 -> "2 h 19 min" */
export const minutos = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
export const COMO_ESTA = { completo: 'completo', emision: 'en emisión', proximo: 'por estrenar', pausa: 'en pausa', cancelado: 'cancelado' };

const GENEROS: Record<string, string> = {
  Action: 'Acción', Adventure: 'Aventura', Comedy: 'Comedia', Drama: 'Drama', Ecchi: 'Ecchi', Fantasy: 'Fantasía', Horror: 'Terror',
  'Mahou Shoujo': 'Chicas mágicas', Mecha: 'Mecha', Music: 'Música', Mystery: 'Misterio', Psychological: 'Psicológico', Romance: 'Romance',
  'Sci-Fi': 'Ciencia ficción', 'Slice of Life': 'Vida cotidiana', Sports: 'Deportes', Supernatural: 'Sobrenatural', Thriller: 'Suspenso',
  Animation: 'Animación', Western: 'Vaqueros', Reality: 'Telerrealidad', History: 'Histórico',
  Historical: 'Histórico', Wuxia: 'Wuxia', Business: 'Negocios', Crime: 'Crimen', Family: 'Familia', Food: 'Comida', Friendship: 'Amistad',
  Law: 'Legal', Life: 'Vida', 'Martial Arts': 'Artes marciales', Medical: 'Médico', Melodrama: 'Melodrama', Military: 'Militar',
  Political: 'Política', School: 'Escolar', Youth: 'Juventud', War: 'Guerra', Detective: 'Detectives', Investigation: 'Investigación',
  Suspense: 'Suspenso', Documentary: 'Documental', Sitcom: 'Comedia de situación', 'Tokusatsu': 'Tokusatsu', Mature: 'Adulto', Animals: 'Animales',
};
export const genero = (g: string) => GENEROS[g] ?? g;
const paises = new Intl.DisplayNames([LOCAL], { type: 'region' });
const PROPIOS: Record<string, string> = { KR: 'Corea', HK: 'Hong Kong' };
export const nombrePais = (c: string) => PROPIOS[c] ?? (/^[A-Z]{2}$/.test(c) ? (paises.of(c) ?? c) : c);

/** Texto plano a partir de una descripción con etiquetas. */
export function plano(html: string | null | undefined): string {
  if (!html) return '';
  const d = new DOMParser().parseFromString(html.replace(/<br\s*\/?>/gi, '\n'), 'text/html');
  return (d.body.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim();
}
export const enlaceSeguro = (u: string | null | undefined) => (u && /^https?:\/\//i.test(u) ? u : undefined);
