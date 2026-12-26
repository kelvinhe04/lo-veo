import type { Titulo } from './tipos';
export const CAMPOS: string;
export const PARTES: number;
export const PAIS_MDL: Record<string, string>;
export function deAnilist(m: any, previo?: Titulo): Titulo;
/** Filas cortas del catálogo de películas y series. */
export function aFila(t: Titulo, generos: string[]): unknown[];
export function deFila(f: any[], k: 'p' | 's', generos: string[]): Titulo;
export function deMdl(t: Titulo, f: any): Titulo;
export function fechaMdl(s: string | null | undefined): string | null;
