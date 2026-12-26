/** a: anime, d: C-drama, p: película, s: serie. */
export type K = 'a' | 'd' | 'p' | 's';
export type Categoria = 'anime' | 'drama' | 'peliculas' | 'series';
export type EstadoTitulo = 'emision' | 'completo' | 'proximo' | 'pausa' | 'cancelado';
export type Fuente = 'al' | 'kit' | 'mal' | 'mdl' | 'bgm' | 'tvm' | 'imdb' | 'tmdb' | 'rt';
export type Tier = 'S' | 'A' | 'B' | 'C' | 'D' | '-';

export interface Proximo {
  ep: number;
  /** Temporada, solo en series. */
  temp?: number;
  /** Último episodio cuando salen varios a la vez. */
  hasta?: number;
  /** Segundos UTC. */
  at: number;
  /** 1 cuando se conoce el día pero no la hora. */
  aprox?: 1;
}

export interface Titulo {
  k: K;
  id: number;
  slug?: string;
  mal?: number;
  kit?: number;
  bgm?: number;
  tvm?: number;
  imdb?: string;
  t: string;
  t2?: string;
  img: string;
  /** Imagen ancha. */
  fondo?: string;
  /** Tráiler en YouTube. */
  tra?: string;
  est: EstadoTitulo;
  fmt?: string;
  eps: number | null;
  /** Temporadas. */
  nt?: number;
  /** Episodios ya emitidos. */
  emi?: number | null;
  dur: number | null;
  prox: Proximo | null;
  cad?: { cada?: number; eps?: number; dias?: number[] };
  ini: string | null;
  fin: string | null;
  temp?: string | null;
  org?: string;
  gen: string[];
  net?: string;
  pop: number;
  tend?: number;
  /** 1 cuando no se sabe en qué servicios está. */
  sinDonde?: 1;
  /** Porcentaje de gente que lo dejó a medias. */
  drop?: number | null;
  /** [calificación de 0 a 10, votos] por página. */
  src: Partial<Record<Fuente, [number, number]>>;
}

export type EstadoLista = 'viendo' | 'pendiente' | 'completado' | 'pausado' | 'abandonado';

export interface Entrada {
  /** "a:21", "d:729705", "p:111161" o "s:944947" */
  clave: string;
  estado: EstadoLista;
  progreso: number;
  nota: number;
  /** Segundos UTC del último cambio. */
  cambio: number;
  /** Lo mínimo para mostrarla aunque el título no esté en los datos. */
  t: string;
  img: string;
  eps: number | null;
  slug?: string;
  mal?: number;
}

/** Un video que se puede ver dentro de la página: una lista oficial de YouTube o una película de Internet Archive. */
export interface Aqui {
  /** Lista de YouTube. */
  l?: string;
  /** Canal que la publica. */
  c?: string;
  /** Episodios completos que tiene. */
  n?: number;
  /** Países donde se puede ver, o "*". */
  p?: string;
  /** Idioma de los subtítulos o del doblaje. */
  i?: string;
  /** 1 si está doblada. */
  d?: 1;
  /** Identificador en Internet Archive y archivo de video dentro de él. */
  ia?: string;
  v?: string;
}
/** Dónde está un título en un país: g = gratis [servicio, enlace], s = con suscripción. */
export interface Donde {
  g?: [string, string][];
  s?: string[];
}
