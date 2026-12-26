import { computed, effect, signal } from '@preact/signals';
import { cadaCategoria, esCategoria, porId, porK } from './categorias';
import type { Aqui, Categoria, Donde, EstadoTitulo, K, Titulo } from './tipos';

export type Vista = 'tiers' | 'gratis' | 'tabla' | 'calendario' | 'lista';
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

// ------------------------------------------------------------ ruta: #/anime, #/series/tabla, #/anime/t/21

const VISTAS: Vista[] = ['tiers', 'gratis', 'tabla', 'calendario', 'lista'];
function leerRuta(anterior?: Ruta): Ruta {
  const [cat, b, c] = location.hash.replace(/^#\/?/, '').split('/');
  const guardada = leerLocal<string>('cat', 'anime');
  const categoria: Categoria = esCategoria(cat) ? cat : esCategoria(guardada) ? guardada : 'anime';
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
export const enlaceTitulo = (t: { k: K; id: number; slug?: string }) => `#/${porK[t.k].id}/t/${t.slug ?? t.id}`;
effect(() => {
  guardarLocal('cat', ruta.value.cat);
});

// ------------------------------------------------------------ datos

/** Todos los títulos por clave: "a:21", "d:729705", "p:111161", "s:944947". */
export const titulos = signal<ReadonlyMap<string, Titulo>>(new Map());
export const claveDe = (t: { k: K; id: number }) => `${t.k}:${t.id}`;
/** Momento en que se recolectaron los datos de cada categoría (segundos UTC). */
export const generado = signal<Record<Categoria, number>>(cadaCategoria(() => 0));
export const carga = signal<Record<Categoria, 'cargando' | 'lista' | 'error'>>(cadaCategoria(() => 'cargando'));
export type Historial = Record<string, [number, number, number][]>;
export const historial = signal<Record<Categoria, Historial>>(cadaCategoria(() => ({})));

export const deCategoria = computed(() => {
  const { k } = porId[ruta.value.cat];
  return [...titulos.value.values()].filter((t) => t.k === k);
});

// ------------------------------------------------------------ dónde ver

/** Países con datos de dónde ver. La zona horaria del navegador decide el primero. */
export const PAISES_VER: Record<string, string> = {
  PA: 'Panamá', MX: 'México', CO: 'Colombia', AR: 'Argentina', CL: 'Chile', PE: 'Perú', EC: 'Ecuador', CR: 'Costa Rica', ES: 'España', US: 'Estados Unidos',
};
const ZONAS: [RegExp, string][] = [
  [/Panama/, 'PA'], [/Mexico|Cancun|Monterrey|Tijuana|Merida|Chihuahua|Hermosillo|Mazatlan|Ojinaga|Matamoros|Bahia_Banderas|Juarez/, 'MX'], [/Bogota/, 'CO'],
  [/Argentina|Buenos_Aires/, 'AR'], [/Santiago|Punta_Arenas/, 'CL'], [/Lima/, 'PE'], [/Guayaquil|Galapagos/, 'EC'], [/Costa_Rica/, 'CR'],
  [/Madrid|Canary|Ceuta/, 'ES'], [/New_York|Chicago|Denver|Los_Angeles|Phoenix|Detroit|Anchorage|Honolulu|Boise|Indiana/, 'US'],
];
const zona = Intl.DateTimeFormat().resolvedOptions().timeZone;
const guardado = leerLocal<string>('pais', '');
export const pais = signal<string>(guardado in PAISES_VER ? guardado : (ZONAS.find(([r]) => r.test(zona))?.[1] ?? 'MX'));
export const elegirPais = (p: string) => {
  pais.value = p;
  guardarLocal('pais', p);
};
/** Lo que se puede ver dentro de la página, por clave. */
export const aqui = signal<Record<string, Aqui[]>>({});
/** Servicios que tienen cada título en el país elegido. */
export const donde = signal<Record<string, Donde>>({});
/** Si la lista trae todos los episodios que han salido, no solo una muestra. */
export function entero(a: Aqui, t: Titulo | undefined): boolean {
  const hay = t?.est === 'emision' ? (t.emi ?? t.eps) : t?.eps;
  return !!a.ia || !a.n || !hay || a.n >= hay * 0.9;
}
/** Videos que funcionan en el país elegido, los completos primero. */
export function seVeAqui(clave: string): Aqui[] {
  const t = titulos.value.get(clave);
  // La lista de algo sin estrenar es de temporadas anteriores.
  if (t?.est === 'proximo') return [];
  return (aqui.value[clave] ?? [])
    .filter((x) => x.ia || x.p === '*' || x.p?.split(' ').includes(pais.value))
    .sort((a, b) => Number(entero(b, t)) - Number(entero(a, t)));
}
export const completoAqui = (clave: string) => seVeAqui(clave).some((a) => entero(a, titulos.value.get(clave)));
export const esGratis = (clave: string) => completoAqui(clave) || !!donde.value[clave]?.g;

// ------------------------------------------------------------ filtros

export interface Filtros {
  estado: 'todos' | EstadoTitulo;
  genero: string;
  anio: string;
  origen: string;
  sinVistos: boolean;
  gratis: boolean;
}
const LIMPIOS: Filtros = { estado: 'todos', genero: '', anio: '', origen: '', sinVistos: false, gratis: false };
export const filtros = signal<Record<Categoria, Filtros>>(cadaCategoria(() => ({ ...LIMPIOS })));
export const filtro = computed(() => filtros.value[ruta.value.cat]);
export const filtrar = (p: Partial<Filtros>) =>
  (filtros.value = { ...filtros.value, [ruta.value.cat]: { ...filtro.value, ...p } });
export const quitarFiltros = () => filtrar(LIMPIOS);

/** Cómo se acomodan los títulos dentro de cada tier. */
export type Orden = 'conocidos' | 'nota';
export const orden = signal<Orden>(leerLocal<Orden>('orden', 'conocidos'));
export const ordenar = (o: Orden) => {
  orden.value = o;
  guardarLocal('orden', o);
};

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
