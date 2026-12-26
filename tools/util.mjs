// Lo que comparten los recolectores: leer y guardar datos, pedir JSON con reintentos y repartir el trabajo.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const CARPETA = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'data');
export const UA = { 'User-Agent': 'lo-veo-tierlist/1.0' };
export const AHORA = Math.floor(Date.now() / 1000);
export const DIA = Math.floor(AHORA / 86400);
export const HORA = 3600;
export const DIAS_HISTORIAL = 60;

export const espera = (ms) => new Promise((r) => setTimeout(r, ms));
export const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

export async function leer(nombre, defecto) {
  try {
    return JSON.parse(await readFile(path.join(CARPETA, nombre), 'utf8'));
  } catch {
    return defecto;
  }
}
export const guardar = (nombre, datos) => writeFile(path.join(CARPETA, nombre), JSON.stringify(datos));

export async function json(url, opciones = {}, intentos = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, {
        ...opciones,
        headers: { ...UA, ...opciones.headers },
        signal: AbortSignal.timeout(opciones.limite ?? 40000),
      });
      if (r.status === 429) {
        await espera((Number(r.headers.get('retry-after')) || 30) * 1000);
        throw new Error('429');
      }
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) {
      if (i >= intentos) throw new Error(`${url.slice(0, 90)}: ${e.message}`);
      await espera(1500 * i);
    }
  }
}

/** TVmaze acepta 20 consultas cada 10 segundos, y varias partes le preguntan a la vez: todas pasan por esta fila. */
let turnoTv = 0;
export async function tvmaze(ruta, opciones) {
  turnoTv = Math.max(turnoTv + 520, Date.now());
  await espera(turnoTv - Date.now());
  return json(`https://api.tvmaze.com/${ruta}`, opciones);
}

/** Recorre una lista con varias peticiones a la vez; un fallo suelto no detiene al resto. */
export async function enParalelo(lista, n, tarea) {
  let i = 0;
  let fallos = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (i < lista.length) {
        const x = lista[i++];
        try {
          await tarea(x);
        } catch (e) {
          fallos++;
          if (fallos <= 3) log('  fallo:', e.message);
        }
      }
    }),
  );
  return fallos;
}

export const limpio = (s) => (s ?? '').toLowerCase().replaceAll('×', 'x').normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '');
