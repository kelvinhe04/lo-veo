// Capturas en headless de la página compilada: node pruebas/capturas.mjs [ruta] [ancho] [alto] [nombre] [light|dark] [espera] [bajar]
import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
const [ruta = '#/anime', ancho = '1440', alto = '900', nombre = 'captura', tema = 'light', espera = '5000', bajar = '0'] = process.argv.slice(2);
await mkdir('pruebas/capturas', { recursive: true });
const nav = await chromium.launch({ headless: true, channel: 'chrome', ignoreDefaultArgs: ['--hide-scrollbars'] });
const pag = await nav.newPage({ viewport: { width: +ancho, height: +alto }, colorScheme: tema, locale: 'es-PA', timezoneId: 'America/Panama' });
const errores = [];
pag.on('pageerror', (e) => errores.push(e.message));
pag.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
await pag.goto(`${process.env.URL_BASE ?? 'http://localhost:4173/'}${ruta}`);
await pag.waitForTimeout(+espera);
if (+bajar) {
  await pag.mouse.move(+ancho / 2, +alto / 2);
  await pag.evaluate((y) => scrollTo(0, y), +bajar);
  await pag.waitForTimeout(1200);
}
await pag.screenshot({ path: `pruebas/capturas/${nombre}.png` });
const ancho2 = await pag.evaluate(() => document.documentElement.scrollWidth - innerWidth);
console.log(nombre, 'desborde', ancho2, 'errores', errores);
await nav.close();
