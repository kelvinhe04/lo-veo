import type { Categoria, K } from './tipos';

export interface Cat {
  id: Categoria;
  k: K;
  nombre: string;
  /** Texto de la caja de búsqueda. */
  buscar: string;
  /** Página donde se busca lo que no está en los datos. */
  fuente: string;
  /** "Aún no llevas ningún..." */
  ninguno: string;
}
export const CATEGORIAS: Cat[] = [
  { id: 'anime', k: 'a', nombre: 'Anime', buscar: 'Buscar un anime', fuente: 'AniList', ninguno: 'ningún anime' },
  { id: 'drama', k: 'd', nombre: 'C-drama', buscar: 'Buscar un C-drama', fuente: 'MyDramaList', ninguno: 'ningún C-drama' },
  { id: 'peliculas', k: 'p', nombre: 'Películas', buscar: 'Buscar una película', fuente: 'Cinemeta', ninguno: 'ninguna película' },
  { id: 'series', k: 's', nombre: 'Series', buscar: 'Buscar una serie', fuente: 'Cinemeta', ninguno: 'ninguna serie' },
];
export const porId = Object.fromEntries(CATEGORIAS.map((c) => [c.id, c])) as Record<Categoria, Cat>;
export const porK = Object.fromEntries(CATEGORIAS.map((c) => [c.k, c])) as Record<K, Cat>;
export const esCategoria = (s: string): s is Categoria => s in porId;
/** El mismo valor inicial para cada categoría. */
export const cadaCategoria = <T>(f: (c: Cat) => T) => Object.fromEntries(CATEGORIAS.map((c) => [c.id, f(c)])) as Record<Categoria, T>;
