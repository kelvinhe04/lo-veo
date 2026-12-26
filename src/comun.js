// Lo que comparten la página y el recolector: cómo se convierte cada respuesta en un título.

/** En cuántos archivos se reparten las sinopsis de películas y series. */
export const PARTES = 24;

export const CAMPOS = `id idMal title{romaji english native} coverImage{large} bannerImage trailer{id site} format status episodes duration
 season seasonYear startDate{year month day} endDate{year month day} genres averageScore popularity trending
 countryOfOrigin nextAiringEpisode{episode airingAt} airingSchedule(notYetAired:true,perPage:3){nodes{episode airingAt}}
 studios(isMain:true){nodes{name}} stats{scoreDistribution{score amount} statusDistribution{status amount}}`;

const ESTADO = {
  RELEASING: 'emision', FINISHED: 'completo', NOT_YET_RELEASED: 'proximo', HIATUS: 'pausa', CANCELLED: 'cancelado',
};
const FORMATO = {
  TV: 'Serie', TV_SHORT: 'Serie corta', MOVIE: 'Película', SPECIAL: 'Especial', OVA: 'OVA', ONA: 'Serie web', MUSIC: 'Música',
};
const fecha = (f) =>
  f?.year ? [f.year, f.month, f.day].filter(Boolean).map((n) => String(n).padStart(2, '0')).join('-') : null;

/** Días entre un episodio y el siguiente, según los que ya tienen fecha. */
function cadencia(nodos = []) {
  if (nodos.length < 2) return undefined;
  const pasos = nodos.slice(1).map((n, i) => Math.round((n.airingAt - nodos[i].airingAt) / 86400));
  const cada = Math.min(...pasos);
  return cada > 0 ? { cada } : undefined;
}

export function deAnilist(m, previo) {
  const votos = m.stats?.scoreDistribution?.reduce((s, x) => s + x.amount, 0) ?? 0;
  const est = Object.fromEntries((m.stats?.statusDistribution ?? []).map((x) => [x.status, x.amount]));
  const empezaron = (est.CURRENT ?? 0) + (est.COMPLETED ?? 0) + (est.DROPPED ?? 0) + (est.PAUSED ?? 0);
  const prox = m.nextAiringEpisode;
  return {
    k: 'a',
    id: m.id,
    mal: m.idMal ?? undefined,
    kit: previo?.kit,
    t: m.title.english || m.title.romaji,
    t2: m.title.english && m.title.english !== m.title.romaji ? m.title.romaji : m.title.native,
    img: m.coverImage.large,
    fondo: m.bannerImage ?? previo?.fondo,
    tra: m.trailer?.site === 'youtube' ? m.trailer.id : undefined,
    est: ESTADO[m.status] ?? 'completo',
    fmt: FORMATO[m.format] ?? m.format,
    eps: m.episodes,
    dur: m.duration,
    emi: m.status === 'FINISHED' ? m.episodes : prox ? prox.episode - 1 : null,
    prox: prox ? { ep: prox.episode, at: prox.airingAt } : null,
    cad: cadencia(m.airingSchedule?.nodes) ?? previo?.cad,
    ini: fecha(m.startDate),
    fin: fecha(m.endDate),
    temp: m.season && m.seasonYear ? `${m.seasonYear}-${m.season}` : null,
    org: m.countryOfOrigin,
    gen: m.genres,
    net: m.studios?.nodes?.[0]?.name,
    pop: m.popularity,
    tend: m.trending,
    drop: empezaron > 200 ? Math.round(((est.DROPPED ?? 0) / empezaron) * 1000) / 10 : null,
    src: { ...previo?.src, ...(m.averageScore ? { al: [m.averageScore / 10, votos] } : {}) },
  };
}

const MESES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Dec 23, 2026" o "December 23, 2026" -> "2026-12-23"; "2026" -> "2026". */
export function fechaMdl(s) {
  if (!s) return null;
  const m = /([A-Z][a-z]{2})[a-z]*\.?\s+(\d{1,2}),\s*(\d{4})/.exec(s);
  if (m) return `${m[3]}-${String(MESES.indexOf(m[1]) + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  const a = /\b(\d{4})\b/.exec(s);
  return a ? a[1] : null;
}
const minutos = (s) => {
  const h = /(\d+)\s*hr/.exec(s ?? '');
  const m = /(\d+)\s*min/.exec(s ?? '');
  return (h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0) || null;
};
export const PAIS_MDL = { China: 'CN', Taiwan: 'TW', 'Hong Kong': 'HK' };

/** Vuelca una ficha de MyDramaList sobre un título, sin tocar lo que viene de otras fuentes. */
export function deMdl(t, f) {
  const [ini, fin] = (f.aired ?? '').split(' - ');
  Object.assign(t, {
    t: f.title || t.t,
    t2: f.native_title ?? undefined,
    img: f.poster?.replace(/\?.*$/, '') ?? t.img,
    eps: f.episodes ?? null,
    dur: minutos(f.duration),
    ini: fechaMdl(ini) ?? t.ini ?? null,
    fin: f.aired?.includes(' - ') ? fechaMdl(fin) : fechaMdl(ini),
    gen: f.genres?.length ? f.genres : (t.gen ?? []),
    net: f.original_network?.join(', ') || undefined,
    org: PAIS_MDL[f.country] ?? t.org,
    pop: f.watchers ?? 0,
    fmt: 'Serie',
  });
  if (f.rating) t.src.mdl = [f.rating, f.scored_by ?? 0];
  return t;
}

// El catálogo largo de películas y series viaja en filas cortas, sin nombres de campo: son decenas de miles.
const JW = 'https://images.justwatch.com/poster/';
const ESTADOS = ['completo', 'pausa', 'emision'];
const idTexto = (id) => `tt${String(id).padStart(7, '0')}`;

export function aFila(t, generos) {
  const f = [
    t.id, t.t, t.t2 ?? 0, Number(t.ini) || 0, t.dur ?? 0, t.gen.map((g) => generos.indexOf(g)), t.org ?? 0, Math.round(t.src.imdb[0] * 10), t.src.imdb[1],
    Number(/justwatch\.com\/poster\/(\d+)/.exec(t.img ?? '')?.[1]) || 0,
    ...(t.k === 's' ? [Number(t.fin) || 0, t.eps ?? 0, t.nt ?? 0, ESTADOS.indexOf(t.est), t.prox ?? 0, t.net ?? 0] : []),
  ];
  while (f.at(-1) === 0) f.pop();
  return f;
}

export function deFila(f, k, generos) {
  const [id, t, t2, ini, dur, gen, org, nota, votos, img, fin, eps, nt, est, prox, net] = f;
  const peli = k === 'p';
  const estado = peli ? 'completo' : ESTADOS[est ?? 0];
  return {
    k, id, t, t2: t2 || undefined,
    img: img ? `${JW}${img}/s332/x.webp` : `https://images.metahub.space/poster/medium/${idTexto(id)}/img`,
    // Sin imagen de JustWatch es que tampoco se sabe dónde se ve.
    ...(img ? {} : { sinDonde: 1 }),
    est: estado, fmt: peli ? 'Película' : 'Serie', eps: peli ? 1 : eps || null, nt: nt || undefined, emi: estado === 'completo' ? eps || null : null,
    dur: dur || null, prox: prox || null, ini: ini ? String(ini) : null, fin: peli ? (ini ? String(ini) : null) : fin ? String(fin) : null,
    org: org || undefined, gen: (gen || []).map((g) => generos[g]), net: net || undefined, pop: votos, src: { imdb: [nota / 10, votos] },
  };
}
