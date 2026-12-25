import type { Titulo } from './tipos';
export const CAMPOS: string;
export const PARTES: number;
export const PAIS_MDL: Record<string, string>;
export function deAnilist(m: any, previo?: Titulo): Titulo;
export function deMdl(t: Titulo, f: any): Titulo;
export function fechaMdl(s: string | null | undefined): string | null;
