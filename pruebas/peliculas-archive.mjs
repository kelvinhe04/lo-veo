// Comprueba que cada película de Internet Archive abre en el navegador y tiene imagen: node pruebas/peliculas-archive.mjs [segundos]
// Las que no abran van a datos/archive-no-abren.json, para que el recolector busque otra copia o las quite.
import { chromium } from 'playwright-core';
import { readFile } from 'node:fs/promises';
const l = Object.entries(JSON.parse(await readFile('public/data/aqui.json', 'utf8'))).flatMap(([k, v]) => v.filter((x) => x.ia).map((x) => [k, x]));
const nav = await chromium.launch({ headless: true, channel: 'chrome' });
const LIMITE = Number(process.argv[2] ?? 60) * 1000;
const mal = [];
const tiempos = [];
let i = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  const p = await nav.newPage();
  while (i < l.length) {
    const [k, x] = l[i++];
    const u = `https://archive.org/download/${x.ia}/${x.v.split('/').map(encodeURIComponent).join('/')}`;
    const r = await p.evaluate(([u, limite]) => new Promise((listo) => {
      const v = document.createElement('video');
      const t = performance.now();
      const fin = (que) => (listo([que, v.videoWidth, v.duration, Math.round(performance.now() - t)]), v.removeAttribute('src'), v.load());
      v.muted = true;
      v.onloadeddata = () => fin('bien');
      v.onerror = () => fin(v.error.message);
      setTimeout(() => fin('sin respuesta'), limite);
      v.preload = 'auto';
      v.src = u;
    }), [u, LIMITE]);
    if (r[0] === 'bien' && r[1]) tiempos.push(r[3]);
    else mal.push([k, x.ia, x.v, ...r].join(' | '));
  }
}));
await nav.close();
tiempos.sort((a, b) => a - b);
console.log(`${tiempos.length} de ${l.length} abren; la mitad en ${(tiempos[tiempos.length >> 1] / 1000).toFixed(1)} s y 9 de cada 10 en ${(tiempos[Math.floor(tiempos.length * 0.9)] / 1000).toFixed(1)} s`);
console.log(mal.join('\n'));
