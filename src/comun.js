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
