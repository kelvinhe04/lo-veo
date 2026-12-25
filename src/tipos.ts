export type Categoria = 'anime' | 'drama';
export type EstadoTitulo = 'emision' | 'completo' | 'proximo' | 'pausa' | 'cancelado';
export type Fuente = 'al' | 'kit' | 'mal' | 'mdl' | 'bgm' | 'tvm';
export type Tier = 'S' | 'A' | 'B' | 'C' | 'D' | '-';

export interface Proximo {
  ep: number;
  /** Último episodio cuando salen varios a la vez. */
  hasta?: number;
  /** Segundos UTC. */
  at: number;
  /** 1 cuando se conoce el día pero no la hora. */
  aprox?: 1;
}

export interface Titulo {
  k: 'a' | 'd';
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
  est: EstadoTitulo;
  fmt?: string;
  eps: number | null;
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
  /** Porcentaje de gente que lo dejó a medias. */
  drop?: number | null;
  /** [calificación de 0 a 10, votos] por página. */
  src: Partial<Record<Fuente, [number, number]>>;
}

export type EstadoLista = 'viendo' | 'pendiente' | 'completado' | 'pausado' | 'abandonado';

export interface Entrada {
  /** "a:21" o "d:729705" */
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
