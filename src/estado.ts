import { computed, effect, signal } from '@preact/signals';
import type { Categoria, EstadoTitulo, Titulo } from './tipos';

export type Vista = 'tiers' | 'tabla' | 'calendario' | 'lista';
export interface Ruta {
  cat: Categoria;
  vista: Vista;
  /** Título abierto. */
  abierto: number | null;
  /** Nombre del drama en MyDramaList, para abrir enlaces a títulos que no están en los datos. */
  slug?: string;
}

// ------------------------------------------------------------ almacenamiento local

export function leerLocal<T>(clave: string, defecto: T): T {
  try {
    const v = localStorage.getItem(`lo-veo:${clave}`);
    return v === null ? defecto : (JSON.parse(v) as T);
  } catch {
    return defecto;
  }
}
export function guardarLocal(clave: string, valor: unknown): void {
  try {
    if (valor === null || valor === undefined) localStorage.removeItem(`lo-veo:${clave}`);
    else localStorage.setItem(`lo-veo:${clave}`, JSON.stringify(valor));
  } catch {
    avisar('El navegador no dejó guardar los cambios: revisa el espacio o el modo privado.');
  }
}

// ------------------------------------------------------------ ruta: #/anime, #/drama/tabla, #/anime/t/21

const VISTAS: Vista[] = ['tiers', 'tabla', 'calendario', 'lista'];
function leerRuta(anterior?: Ruta): Ruta {
  const [cat, b, c] = location.hash.replace(/^#\/?/, '').split('/');
  const categoria: Categoria = cat === 'drama' ? 'drama' : cat === 'anime' ? 'anime' : leerLocal<Categoria>('cat', 'anime');
  const id = Number.parseInt(c, 10);
  if (b === 't' && id > 0) {
    const slug = /^\d+-[\w-]+$/.test(c) ? c : undefined;
    return { cat: categoria, vista: anterior?.cat === categoria ? anterior.vista : 'tiers', abierto: id, slug };
  }
  return { cat: categoria, vista: VISTAS.includes(b as Vista) ? (b as Vista) : 'tiers', abierto: null };
}
export const ruta = signal<Ruta>(leerRuta());
addEventListener('hashchange', () => (ruta.value = leerRuta(ruta.value)));
export const enlace = (cat: Categoria, vista: Vista = 'tiers') => `#/${cat}${vista === 'tiers' ? '' : `/${vista}`}`;
export const enlaceTitulo = (t: { k: 'a' | 'd'; id: number; slug?: string }) => `#/${t.k === 'a' ? 'anime' : 'drama'}/t/${t.slug ?? t.id}`;
effect(() => {
  document.documentElement.dataset.cat = ruta.value.cat;
  guardarLocal('cat', ruta.value.cat);
});

// ------------------------------------------------------------ datos

/** Todos los títulos por clave: "a:21", "d:729705". */
export const titulos = signal<ReadonlyMap<string, Titulo>>(new Map());
export const claveDe = (t: { k: 'a' | 'd'; id: number }) => `${t.k}:${t.id}`;
/** Momento en que se recolectaron los datos de cada categoría (segundos UTC). */
export const generado = signal<Record<Categoria, number>>({ anime: 0, drama: 0 });
export const carga = signal<Record<Categoria, 'cargando' | 'lista' | 'error'>>({ anime: 'cargando', drama: 'cargando' });
export type Historial = Record<string, [number, number, number][]>;
export const historial = signal<Record<Categoria, Historial>>({ anime: {}, drama: {} });

export const deCategoria = computed(() => {
  const k = ruta.value.cat === 'anime' ? 'a' : 'd';
  return [...titulos.value.values()].filter((t) => t.k === k);
});

// ------------------------------------------------------------ filtros

export interface Filtros {
  estado: 'todos' | EstadoTitulo;
  genero: string;
  anio: string;
  origen: string;
  sinVistos: boolean;
}
const LIMPIOS: Filtros = { estado: 'todos', genero: '', anio: '', origen: '', sinVistos: false };
export const filtros = signal<Record<Categoria, Filtros>>({ anime: { ...LIMPIOS }, drama: { ...LIMPIOS } });
export const filtro = computed(() => filtros.value[ruta.value.cat]);
export const filtrar = (p: Partial<Filtros>) =>
  (filtros.value = { ...filtros.value, [ruta.value.cat]: { ...filtro.value, ...p } });
export const quitarFiltros = () => filtrar(LIMPIOS);

// ------------------------------------------------------------ reloj

const seg = () => Math.floor(Date.now() / 1000);
/** Cambia cada segundo: solo para los contadores grandes. */
export const segundo = signal(seg());
/** Cambia cada medio minuto: para el resto. */
export const minuto = signal(seg());
setInterval(() => {
  segundo.value = seg();
  if (segundo.value - minuto.value >= 30) minuto.value = segundo.value;
}, 1000);

// ------------------------------------------------------------ mensajes breves

export const mensaje = signal<{ texto: string; id: number } | null>(null);
let reloj: ReturnType<typeof setTimeout>;
export function avisar(texto: string): void {
  mensaje.value = { texto, id: Date.now() };
  clearTimeout(reloj);
  reloj = setTimeout(() => (mensaje.value = null), Math.max(4000, texto.length * 70));
}

// ------------------------------------------------------------ tema

export type Tema = 'auto' | 'claro' | 'oscuro';
export const tema = signal<Tema>(leerLocal<Tema>('tema', 'auto'));
effect(() => {
  document.documentElement.dataset.tema = tema.value;
  guardarLocal('tema', tema.value);
});
export const cuentasAbiertas = signal(false);
