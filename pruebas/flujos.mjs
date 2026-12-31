// Recorre en headless lo que haría una persona: node pruebas/flujos.mjs
import { chromium } from 'playwright-core';
import { readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
const BASE = process.env.URL_BASE ?? 'http://localhost:4173/';
const nav = await chromium.launch({ headless: true, channel: 'chrome', args: ['--mute-audio'], ignoreDefaultArgs: ['--hide-scrollbars'] });
let mal = 0;
const ok = (n, c, x = '') => (console.log(c ? 'bien ' : 'MAL  ', n, x), c || mal++);
async function abrir(ruta) {
  const ctx = await nav.newContext({ viewport: { width: 1280, height: 900 }, locale: 'es-PA', timezoneId: 'America/Panama', acceptDownloads: true });
  const p = await ctx.newPage();
  // Los de un reproductor ajeno no son nuestros.
  p.on('pageerror', (e) => (e.stack ?? '').includes(BASE) && ok('sin errores de página', false, e.message));
  await p.goto(BASE + ruta);
  await p.waitForSelector('.tier .poster:not(.hueso), .calendario, .tabla, .vacio, .milista, .servicio', { timeout: 20000 });
  return p;
}
const lista = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('lo-veo:lista') ?? '{}'));

// Lo que suena y lo que se ve en la portada, contado desde dentro: lo que ejecuta Playwright le cuenta a Chrome como un clic.
async function escuchar(n, ruta = '#/anime') {
  const p = await (await n.newContext({ viewport: { width: 1280, height: 900 }, locale: 'es-PA' })).newPage();
  const e = { suena: false, corre: false, ve: false, aviso: '', suelto: 0, parones: 0 };
  p.on('console', (m) => {
    if (!m.text().startsWith('@@')) return;
    const antes = e.corre;
    Object.assign(e, JSON.parse(m.text().slice(2)));
    if (antes && !e.corre && e.ve) e.parones++;
    if (e.suena && !e.ve) e.suelto++;
  });
  await p.addInitScript(() => {
    const manda = (o) => console.log(`@@${JSON.stringify(o)}`);
    if (window.top !== window) setInterval(() => { const v = document.querySelector('video'); if (v) manda({ corre: !v.paused, suena: !v.paused && !v.muted }); }, 60);
    else setInterval(() => manda({ ve: !!document.querySelector('.fondo-video.asoma'), aviso: document.querySelector('.aviso-sonido')?.textContent ?? '' }), 60);
  });
  await p.goto(BASE + ruta);
  const hasta = async (f, ms) => { for (const fin = Date.now() + ms; Date.now() < fin; await p.waitForTimeout(100)) if (f(e)) return true; return false; };
  return { p, e, hasta };
}

const pruebas = {
  async progreso() {
    const p = await abrir('#/anime');
    await p.getByRole('button', { name: 'En emisión' }).click();
    const n = await p.locator('.poster').count();
    ok('filtro en emisión', n > 20 && (await p.locator('.franja.completo').count()) === 0, `${n} pósters`);
    const primero = p.locator('.poster').first();
    const titulo = await primero.locator('.titulo').innerText();
    await primero.click();
    await p.locator('.ficha .veredicto').waitFor();
    ok('abre la ficha', (await p.locator('.ficha h2').innerText()) === titulo, titulo);
    await p.locator('.ficha').getByRole('button', { name: 'Viendo' }).click();
    await p.locator('.ficha').getByRole('button', { name: 'Sumar un episodio' }).click();
    await p.locator('.ficha').getByRole('button', { name: 'Sumar un episodio' }).click();
    await p.locator('.ficha').getByLabel('Mi nota').selectOption('9');
    let e = Object.values(await lista(p))[0];
    ok('guarda progreso y nota', e?.progreso === 2 && e.nota === 9 && e.estado === 'viendo');
    const [d] = await Promise.all([p.waitForEvent('download'), p.locator('.ficha').getByRole('button', { name: 'Agregar a mi calendario' }).click()]);
    const ics = await readFile(await d.path(), 'utf8');
    ok('calendario .ics', /BEGIN:VEVENT[\s\S]*DTSTART:\d{8}T\d{6}Z[\s\S]*END:VCALENDAR/.test(ics), d.suggestedFilename());
    await p.keyboard.press('Escape');
    await p.waitForTimeout(200);
    ok('Escape cierra y vuelve', (await p.evaluate(() => location.hash)) === '#/anime' && !(await p.locator('.ficha').evaluate((x) => x.open)));
    await p.getByRole('link', { name: /Mi lista/ }).click();
    await p.locator('.milista li').first().waitFor({ timeout: 5000 }).catch(() => {});
    ok('aparece en Mi lista', (await p.locator('.milista li').count()) === 1, await p.locator('.milista .nuevos').innerText().catch(() => 'sin pendientes'));
    await p.locator('.milista').getByRole('button', { name: /Sumar un episodio/ }).click();
    e = Object.values(await lista(p))[0];
    ok('+1 desde la lista', e.progreso === 3);
    await p.reload();
    await p.waitForSelector('.milista');
    ok('sobrevive a recargar', Object.values(await lista(p))[0].progreso === 3);
    await p.getByRole('button', { name: 'Mi tier list' }).click();
    ok('mi tier list', (await p.locator('.tier.tS .poster').count()) === 1);
  },
  async importar() {
    const p = await abrir('#/anime/lista');
    await p.getByRole('button', { name: 'Cuentas' }).click();
    const probar = async (id, u) => {
      await p.fill(`#${id}`, u);
      await p.locator(`form:has(#${id}) button`).click();
      const r = p.locator(`form:has(#${id}) [role=status]`);
      await r.waitFor({ timeout: 45000 });
      return r.innerText();
    };
    ok('AniList inexistente', /no tiene un usuario/.test(await probar('u-anilist', 'zzz-no-existe-9981')));
    const usuario = await p.evaluate(async () => {
      const r = await fetch('https://graphql.anilist.co', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: '{Page(perPage:1){reviews(sort:RATING_DESC,mediaType:ANIME){user{name}}}}' }) });
      return (await r.json()).data.Page.reviews[0].user.name;
    });
    const a = await probar('u-anilist', usuario);
    ok('importa de AniList', Number(/^(\d+)/.exec(a)?.[1]) > 5, a);
    const k = await probar('u-kitsu', 'vikhyat');
    const [mas, igual, sin] = [/^(\d+)/, /y (\d+) actualizados/, /(\d+) no se encontraron/].map((x) => Number(x.exec(k)?.[1] ?? 0));
    const total = await p.evaluate(async () => (await (await fetch('https://kitsu.io/api/edge/library-entries?filter[userId]=1&filter[kind]=anime&page[limit]=1')).json()).meta.count);
    ok('importa de Kitsu', mas + igual + sin <= total && mas > 0 && igual > 0, `${k} (Kitsu dice ${total}; los demás ya estaban igual)`);
    // Cualquiera que haya reseñado un drama tiene lista pública: se toma el primero que salga.
    const deMdl = await p.evaluate(async () => (await (await fetch('https://kuryana.tbdh.app/v2/dramas/729705-hidden-love/reviews')).json()).data.reviews[0].reviewer.slug);
    const m = await probar('u-mdl', deMdl);
    ok('importa de MyDramaList', Number(/^(\d+)/.exec(m)?.[1]) > 5, m);
    const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Exportar para MyAnimeList' }).click()]);
    const xml = await readFile(await d.path(), 'utf8');
    const n = (xml.match(/<anime>/g) ?? []).length;
    ok('exporta a MyAnimeList', n > 5, `${n} títulos`);
    const q = await abrir('#/anime/lista');
    await q.getByRole('button', { name: 'Cuentas' }).click();
    const corto = xml.replace(/(<anime>[\s\S]*?<\/anime>\s*){1}/, (x) => x).split('<anime>');
    const archivo = path.join(tmpdir(), 'lo-veo-prueba.xml');
    await writeFile(archivo, `${corto.slice(0, 31).join('<anime>')}\n</myanimelist>`.replace(/<\/myanimelist>\s*<\/myanimelist>/, '</myanimelist>'));
    await q.locator('input[accept=".xml,.gz"]').setInputFiles(archivo);
    await q.locator('.mensaje p').waitFor({ timeout: 30000 });
    ok('importa el XML de MyAnimeList', /^30 títulos agregados/.test(await q.locator('.mensaje p').innerText()), await q.locator('.mensaje p').innerText());
  },
  async vistas() {
    const buscar = { anime: 'cowboy bebop', drama: 'hidden love', peliculas: 'juegos del hambre', series: 'breaking bad' };
    await Promise.all(Object.keys(buscar).map(async (cat) => {
      const p = await abrir(`#/${cat}`);
      const letras = await p.locator('.tier h2').allInnerTexts();
      const n = await p.locator('.poster').count();
      ok(`${cat}: tiers`, n > 40, `${letras.join(' ')} / ${n} pósters`);
      await p.getByRole('link', { name: 'Tabla' }).click();
      await p.locator('.tabla tbody tr').first().waitFor();
      await p.getByRole('button', { name: cat === 'peliculas' ? 'Estreno' : 'Próximo episodio' }).click();
      if (cat === 'peliculas') await p.getByRole('button', { name: 'Por estrenar' }).click();
      ok(`${cat}: tabla por próximo episodio`, /Ep|Estreno|T\d+ E\d+/.test(await p.locator('.tabla tbody tr .c-prox').first().innerText()), (await p.locator('.tabla tbody tr').first().innerText()).replace(/\s+/g, ' '));
      await p.getByRole('link', { name: 'Calendario' }).click();
      await p.locator('.calendario li').first().waitFor();
      ok(`${cat}: calendario`, (await p.locator('.calendario section').count()) >= 3, (await p.locator('.calendario h2').allInnerTexts()).join(' | '));
      await p.fill('.buscador input', buscar[cat]);
      await p.locator('.resultados a').first().waitFor({ timeout: 15000 });
      await p.waitForTimeout(3500);
      ok(`${cat}: buscador`, true, (await p.locator('.resultados b').allInnerTexts()).join(' | '));
      await p.locator('.resultados a').first().click();
      await p.locator('.ficha .sinopsis').waitFor({ timeout: 20000 });
      ok(`${cat}: ficha con sinopsis`, true, (await p.locator('.ficha .veredicto').innerText()).replace(/\s+/g, ' '));
    }));
  },
  // Los videos se reproducen de verdad: se espera a que avance el reloj del reproductor.
  async portada() {
    // Lo que pasa de verdad dentro del reproductor de YouTube, no lo que dicen los botones.
    const estado = async (p) => {
      const f = p.frames().find((x) => /youtube/.test(x.url()));
      return (await f?.evaluate(() => { const v = document.querySelector('video'); return v && { seg: v.currentTime, corre: !v.paused, mudo: v.muted, id: location.href }; }).catch(() => null)) ?? { seg: 0, corre: false, mudo: true, id: '' };
    };
    const hasta = async (p, f, ms = 20000) => {
      for (const fin = Date.now() + ms; Date.now() < fin; await p.waitForTimeout(300)) if (f(await estado(p))) return true;
      return false;
    };
    // Botones y títulos que YouTube tiene a la vista encima del video.
    const botones = (p) => p.frames().find((x) => /youtube/.test(x.url())).evaluate(() => [...document.querySelectorAll('button,[class*=VideoTitle],.ytp-title')].filter((e) => {
      const b = e.getBoundingClientRect();
      let o = b.width > 8 && b.height > 8 && !/Mostrar controles/.test(e.ariaLabel) ? 1 : 0;
      for (let x = e; x && o; x = x.parentElement) { const s = getComputedStyle(x); o *= s.visibility === 'hidden' ? 0 : Number(s.opacity); }
      return o > 0.1;
    }).length);
    // Compara cada pocas milésimas lo que suena con lo que se ve.
    const desfase = async (p, ms) => {
      let suelto = 0;
      let juntos = false;
      for (const fin = Date.now() + ms; Date.now() < fin; await p.waitForTimeout(25)) {
        const [v, o] = await Promise.all([
          p.frames().find((x) => /youtube/.test(x.url()))?.evaluate(() => { const v = document.querySelector('video'); return !!v && !v.paused && !v.muted; }).catch(() => false),
          p.locator('.fondo-video').evaluate((e) => (e.classList.contains('asoma') ? 1 : 0)).catch(() => 0),
        ]);
        if (v && !o) suelto++;
        if (v && o) juntos = true;
      }
      return { bien: juntos && suelto <= 2, suelto };
    };
    await Promise.all(['anime', 'drama', 'peliculas', 'series'].map(async (cat) => {
      const p = await abrir(`#/${cat}`);
      const corre = await hasta(p, (e) => e.corre && e.mudo && e.seg > 0.5);
      ok(`${cat}: el tráiler arranca solo`, corre, `${await p.locator('.pregunta h2').innerText()} ${(await estado(p)).id.slice(0, 70)}`);
      // YouTube a veces pone un anuncio antes: mientras dura se queda la imagen, así que aquí se espera a que pase.
      const asoma = await p.waitForSelector('.fondo-video.asoma', { timeout: 60000 }).then(() => true, () => false);
      const a = await botones(p);
      await p.waitForTimeout(1500);
      ok(`${cat}: se asoma ya sin los botones de YouTube`, asoma && a === 0 && (await botones(p)) === 0, `${a} a la vista`);
      const m = await p.evaluate(() => {
        const r = (s) => document.querySelector(s).getBoundingClientRect();
        const [c, v, g] = [r('.cartel'), r('.fondo-video iframe'), r('.pestanas')]; // La barra de pestañas no asoma.
        const e = getComputedStyle(document.querySelector('.fondo-video'));
        // Lo que queda del cuadro sin las franjas negras tiene que cubrir la portada entera.
        const w = v.width * e.getPropertyValue('--ancho-util');
        const h = v.height * e.getPropertyValue('--alto-util');
        return { cubre: w >= c.width - 1 && h >= c.height - 1, llena: c.top === 0 && Math.abs(c.bottom - innerHeight) < 1 && g.top > innerHeight - 1, util: [e.getPropertyValue('--ancho-util'), e.getPropertyValue('--alto-util')].map((x) => Number(x).toFixed(2)).join(' x ') };
      });
      ok(`${cat}: llena la pantalla detrás del título`, m.cubre && m.llena, `parte útil ${m.util}`);
    }));
    const p = await abrir('#/anime');
    await hasta(p, (e) => e.corre && e.seg > 0.5);
    await p.getByRole('button', { name: 'Poner sonido' }).click();
    // El sonido entra con la imagen, y la imagen espera a que pase el anuncio si YouTube pone uno.
    await p.waitForSelector('.fondo-video.asoma', { timeout: 60000 });
    ok('pone el sonido', await hasta(p, (e) => e.corre && !e.mudo, 6000));
    const primero = (await estado(p)).id;
    await p.getByRole('button', { name: 'Otra sugerencia' }).click();
    const junto = await desfase(p, 9000);
    ok('el sonido entra a la vez que la imagen', junto.bien, `${junto.suelto} muestras con sonido y sin imagen`);
    ok('otra sugerencia cambia el tráiler y sigue con sonido', await hasta(p, (e) => e.id !== primero && e.corre && !e.mudo && e.seg > 0.5));
    await p.locator('.pregunta').getByRole('link', { name: 'Abrir la ficha' }).click();
    ok('se pausa detrás de una ficha', await hasta(p, (e) => !e.corre, 6000));
    await p.keyboard.press('Escape');
    const vuelta = await desfase(p, 6000);
    ok('sigue al cerrarla, con imagen y sonido juntos', vuelta.bien && (await hasta(p, (e) => e.corre, 2000)), `${vuelta.suelto} muestras con sonido y sin imagen`);
    await p.evaluate(() => scrollTo(0, 2500));
    ok('se pausa al bajar', await hasta(p, (e) => !e.corre, 6000));
    await p.evaluate(() => scrollTo(0, 0));
    await hasta(p, (e) => e.corre, 8000);
    await p.getByRole('button', { name: 'Pausar tráiler' }).click();
    ok('el botón lo pausa y vuelve la imagen', (await hasta(p, (e) => !e.corre, 6000)) && (await p.locator('.fondo-video.asoma').count()) === 0);
    await p.reload();
    await p.waitForSelector('.fondo-video', { state: 'attached' });
    await p.waitForTimeout(3000);
    ok('recuerda que lo pausaron', (await p.locator('.fondo-video iframe').count()) === 0);
    await p.getByRole('button', { name: 'Reproducir tráiler' }).click();
    ok('vuelve a correr al pedirlo', await hasta(p, (e) => e.corre));

    // Sin tráiler que sirva, la portada se queda con la imagen de siempre.
    const ctx = await nav.newContext({ viewport: { width: 1280, height: 900 } });
    const q = await ctx.newPage();
    await q.route('**/data/trailers.json*', (r) => r.fulfill({ json: { t: {} } }));
    await q.route('**/data/anime.json*', async (r) => { const d = await (await r.fetch()).json(); for (const t of d.titulos) t.tra = 'aaaaaaaaaaa'; await r.fulfill({ json: d }); });
    await q.route('**/data/aqui.json*', (r) => r.fulfill({ json: {} }));
    // Las votaciones en vivo y el resto del catálogo traen tráilers buenos.
    await q.route(/graphql\.anilist\.co|data\/anime-mas/, (r) => r.abort());
    // Desde el principio de la carga: el error puede llegar antes de que termine.
    await q.goto(`${BASE}#/anime`, { waitUntil: 'commit' });
    await q.waitForSelector('.fondo-video', { state: 'attached' });
    ok('un tráiler roto deja la imagen', await q.waitForSelector('.cartel:not(:has(.fondo-video)) .telon', { timeout: 15000 }).then(() => true, () => false));
    // Si solo falla el de la sugerencia, le toca a otra que sí tenga video; si fallan todos, no va saltando de título en título.
    const falso = async (r) => {
      const d = await (await r.fetch()).json();
      Object.keys(d.t).filter((k) => k[0] === 'p').forEach((k, i) => (d.t[k] = [`aaaaaaaa${100 + i}`, d.dia]));
      await r.fulfill({ json: d });
    };
    // Con solo dos tráilers, uno roto, da igual con cuál empiece: termina en el que sirve.
    const soloDos = async (r) => {
      const d = await (await r.fetch()).json();
      d.t = { 'p:111161': ['aaaaaaaaaaa', d.dia], 'p:68646': d.t['p:68646'] };
      await r.fulfill({ json: d });
    };
    const [primera, segunda, todos] = await Promise.all([[soloDos, 0], [soloDos, 0.999], [falso, 0]].map(async ([datos, azar]) => {
      const x = await (await nav.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
      await x.addInitScript((n) => (Math.random = () => n), azar);
      await x.route('**/data/trailers.json*', datos);
      await x.route('**/data/aqui.json*', (r) => r.fulfill({ json: {} }));
      await x.goto(`${BASE}#/peliculas`);
      return x;
    }));
    const quedan = await Promise.all([primera, segunda].map(async (x) => ((await hasta(x, (e) => e.corre && e.seg > 0.5)) ? x.locator('.cartel h2').innerText() : 'no corre')));
    ok('si un tráiler falla, pasa a otra sugerencia', quedan.every((x) => /El [Pp]adrino/.test(x)), quedan.join(' | '));
    await todos.waitForSelector('.cartel:not(:has(.fondo-video)) .telon', { timeout: 20000 });
    const quieta = await todos.locator('.cartel h2').innerText();
    await todos.waitForTimeout(4000);
    ok('si fallan todos, se queda quieta con la imagen', (await todos.locator('.cartel h2').innerText()) === quieta && (await todos.locator('.fondo-video').count()) === 0, quieta);
    const calma = await nav.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    const c = await calma.newPage();
    await c.goto(`${BASE}#/anime`);
    await c.waitForSelector('.fondo-video', { state: 'attached' });
    await c.waitForTimeout(2500);
    ok('no arranca solo si se pidió menos movimiento', (await c.locator('.fondo-video iframe').count()) === 0);
  },
  async gratis() {
    const leer = async (n) => (await fetch(`${BASE}data/${n}.json`)).json();
    const videos = await leer('aqui');
    const completas = async (cat, k) => {
      const hay = new Map((await leer(cat)).titulos.filter((t) => t.est !== 'proximo').map((t) => [`${k}:${t.id}`, t.est === 'emision' ? (t.emi ?? t.eps) : t.eps]));
      return Object.entries(videos).filter(([c, l]) => hay.has(c) && l.some((x) => x.ia || ((x.p === '*' || x.p.split(' ').includes('PA')) && (!x.n || !hay.get(c) || x.n >= hay.get(c) * 0.9)))).length;
    };
    await Promise.all([['anime', 'a'], ['drama', 'd'], ['peliculas', 'p']].map(async ([cat, k]) => {
      const p = await abrir(`#/${cat}/gratis`);
      const esperadas = await completas(cat, k);
      const grupos = (await p.locator('.servicio h2').allInnerTexts()).join(', ');
      ok(`${cat}: ver gratis`, grupos.startsWith('Aquí mismo') && (await p.locator('.servicio').first().innerText()).includes(`${esperadas} títulos`), `${grupos} (${esperadas} aquí mismo)`);
      await p.locator('.servicio .poster').first().click();
      await p.locator('.videos button').first().click();
      const cuadro = p.locator('.pantalla :is(iframe, video)');
      // Hay conexiones desde las que Internet Archive no responde: ahí lo que se revisa es que la página lo diga.
      if (cat === 'peliculas' && !(await fetch('https://archive.org/', { signal: AbortSignal.timeout(15000) }).then((r) => r.ok, () => false))) {
        ok('peliculas: avisa que Internet Archive no responde', await p.locator('.sin-video').waitFor({ timeout: 45000 }).then(() => true, () => false));
        return;
      }
      await cuadro.waitFor();
      let seg = 0;
      for (let i = 0; i < 24 && seg < 1; i++) {
        await p.waitForTimeout(1500);
        for (const f of p.frames()) seg = Math.max(seg, await f.evaluate(() => {
          const v = [];
          const ver = (r) => { for (const e of r.querySelectorAll('*')) { if (e.tagName === 'VIDEO') v.push(e.currentTime); if (e.shadowRoot) ver(e.shadowRoot); } };
          ver(document);
          return Math.max(0, ...v);
        }).catch(() => 0));
      }
      if (cat === 'peliculas') {
        await p.evaluate(() => (document.querySelector('.pantalla video').currentTime = 600));
        const anotado = await p.waitForFunction(() => Object.values(JSON.parse(localStorage.getItem('lo-veo:minutos') ?? '{}'))[0] >= 600, null, { timeout: 25000 }).then(() => true, () => false);
        ok('recuerda el minuto de la película', anotado);
      }
      ok(`${cat}: el video corre dentro de la página`, seg >= 1, `${await p.locator('.ficha h2').innerText()}, segundo ${seg.toFixed(1)}, ${await cuadro.getAttribute('src')}`);
    }));
    const p = await abrir('#/drama/gratis');
    const antes = await p.locator('.servicio h2').allInnerTexts();
    await p.locator('.pais select').first().selectOption('MX');
    await p.waitForTimeout(1500);
    const luego = await p.locator('.servicio h2').allInnerTexts();
    ok('cambiar de país cambia los servicios', luego.length > 0 && (await p.evaluate(() => localStorage.getItem('lo-veo:pais')))?.includes('MX'), `${antes} -> ${luego}`);
    await p.goto(`${BASE}#/peliculas`);
    await p.waitForSelector('.tier .poster:not(.hueso)');
    const todas = await p.locator('.poster').count();
    await p.getByLabel(/Gratis en/).check();
    const pocas = await p.locator('.poster').count();
    ok('filtro gratis', pocas > 0 && pocas < todas && (await p.locator('.poster .gratis').count()) === pocas, `${pocas} de ${todas}`);
  },
  async puntero() {
    const p = await abrir('#/peliculas');
    ok('puntero propio', /url\("data:image\/svg/.test(await p.evaluate(() => getComputedStyle(document.body).cursor)));
    const poster = p.locator('.tS .poster').first();
    await poster.scrollIntoViewIfNeeded();
    const c = await poster.boundingBox();
    await p.mouse.move(c.x + 40, c.y + 60, { steps: 3 });
    await p.waitForTimeout(300);
    ok('la nota acompaña al puntero', /^S\s*\d\.\d$/.test(await p.locator('.disco.visible').innerText()), (await p.locator('.disco').innerText()).replace(/\s+/g, ' '));
    // De una fila a la siguiente, y parado en el espacio entre las dos, la etiqueta no se separa del puntero.
    const paso = await p.evaluate(() => {
      scrollTo(0, document.querySelector('.tier.tS').getBoundingClientRect().top + scrollY - 100);
      const l = [...document.querySelectorAll('.tS .poster')].map((x) => x.getBoundingClientRect());
      const b = l.find((x) => x.top >= l[0].bottom && Math.abs(x.left - l[0].left) < 5);
      const reg = (window.reg = []);
      const m = { x: 0, y: 0 };
      addEventListener('pointermove', (e) => ([m.x, m.y] = [e.clientX, e.clientY]), true);
      const d = document.querySelector('.disco');
      (function mirar() {
        const r = d.getBoundingClientRect();
        reg.push([Number(getComputedStyle(d).opacity), Math.hypot(r.left - m.x, r.top - m.y)]);
        requestAnimationFrame(mirar);
      })();
      return { x: l[0].left + 60, desde: l[0].bottom - 60, hueco: (l[0].bottom + b.top) / 2, hasta: b.top + 60 };
    });
    const bajar = async (a, b) => { for (let y = a; y <= b; y += 6) { await p.mouse.move(paso.x, y); await p.waitForTimeout(8); } };
    await p.mouse.move(paso.x, paso.desde);
    await p.waitForTimeout(400);
    await p.evaluate(() => (reg.length = 0));
    await bajar(paso.desde, paso.hasta);
    const cruce = await p.evaluate(() => reg.slice());
    ok('la nota no parpadea entre filas', cruce.length > 10 && cruce.every(([o, d]) => o > 0.95 && d < 60), `${cruce.length} cuadros, hasta ${Math.round(Math.max(...cruce.map((r) => r[1])))} px`);
    await bajar(paso.desde, paso.hueco);
    await p.evaluate(() => (reg.length = 0));
    await p.waitForTimeout(700);
    const quieto = await p.evaluate(() => reg.slice());
    ok('se apaga en su sitio si no hay nada debajo', quieto.at(-1)[0] === 0 && quieto.every(([, d]) => d < 60), `hasta ${Math.round(Math.max(...quieto.map((r) => r[1])))} px`);
    const calor = () => p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--calor').trim());
    const arriba = await calor();
    await p.locator('.tB h2').scrollIntoViewIfNeeded();
    await p.evaluate(() => scrollTo(0, document.querySelector('.tB').offsetTop - 60));
    await p.waitForFunction((c) => getComputedStyle(document.documentElement).getPropertyValue('--calor').trim() !== c, arriba, { timeout: 4000 }).catch(() => {});
    ok('la barra cambia con el tier', (await calor()) !== arriba && (await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--pista'))).includes('gradient'), `${arriba} -> ${await calor()}`);
    await p.getByRole('button', { name: /puntero/i }).click();
    ok('se puede volver al puntero normal', !/url\(/.test(await p.evaluate(() => getComputedStyle(document.body).cursor)));
  },
  async catalogo() {
    const p = await abrir('#/anime');
    const visto = (t) => p.locator('.tier .poster', { hasText: t }).first().isVisible();
    ok('Naruto y Shippuden se ven sin abrir nada', (await visto(/^\D*Naruto\b(?!:)/)) && (await visto('Naruto: Shippuden')));
    const total = async () => (await p.locator('.tier header p:nth-of-type(2)').allInnerTexts()).reduce((s, x) => s + Number(x.replace(/\D/g, '')), 0);
    const antes = await total();
    const primeros = () => p.locator('.tier.tS .poster').evaluateAll((l) => l.slice(0, 6).map((x) => x.getAttribute('href')).join());
    const fila = await primeros();
    const portada = await p.locator('.cartel h2').innerText();
    await p.waitForFunction(() => [...document.querySelectorAll('.tier header p:nth-of-type(2)')].reduce((s, x) => s + Number(x.textContent.replace(/\D/g, '')), 0) > 5000, null, { timeout: 30000 });
    ok('llega el catálogo completo', true, `${antes} -> ${await total()} títulos`);
    ok('nada se mueve cuando llega', (await primeros()) === fila && (await p.locator('.cartel h2').innerText()) === portada, portada);
    await p.fill('.buscador input', 'naruto');
    await p.waitForTimeout(300);
    const l = await p.locator('.resultados b').allInnerTexts();
    ok('el buscador trae también sus películas', l.filter((x) => /naruto/i.test(x)).length >= 6, l.join(' | '));
    await p.keyboard.press('Escape');
    const notas = () => p.locator('.tier.tA .poster .nota').evaluateAll((x) => x.map((y) => Number(y.textContent.replace(',', '.'))));
    await p.getByLabel('Orden dentro de cada tier').selectOption('nota');
    const n = await notas();
    ok('se puede ordenar por nota', n.length > 10 && n.every((x, i) => !i || x <= n[i - 1]), n.slice(0, 8).join(' '));
    await p.reload();
    await p.waitForSelector('.tier .poster');
    ok('recuerda el orden elegido', (await p.getByLabel('Orden dentro de cada tier').inputValue()) === 'nota');
  },
  // Las otras tres listas también llegan enteras, y lo que casi nadie conoce se encuentra y se abre.
  async completas() {
    await Promise.all(
      [
        ['drama', 15000, 'Meteor Garden', /Meteor Garden/],
        ['peliculas', 45000, 'Nazareno Cruz', /Nazareno Cruz y el lobo/],
        ['series', 12000, 'El Chapulín Colorado', /Chapul[ií]n/],
      ].map(async ([cat, minimo, busca, sale]) => {
        const p = await abrir(`#/${cat}`);
        await p.waitForSelector('.tier.tS .poster');
        const primeros = () => p.locator('.tier.tS .poster').evaluateAll((l) => l.slice(0, 6).map((x) => x.getAttribute('href')).join());
        await p.waitForTimeout(1600);
        const fila = await primeros();
        const portada = await p.locator('.cartel h2').innerText();
        const total = () => p.locator('.tier header p:nth-of-type(2)').evaluateAll((l) => l.reduce((s, x) => s + Number(x.textContent.replace(/\D/g, '')), 0));
        for (let i = 0; i < 60 && (await total()) < minimo; i++) await p.waitForTimeout(500);
        const n = await total();
        ok(`${cat}: llega el catálogo completo`, n >= minimo, `${n} títulos`);
        ok(`${cat}: nada se mueve cuando llega`, (await primeros()) === fila && (await p.locator('.cartel h2').innerText()) === portada, portada);
        await p.fill('.buscador input', busca);
        const r = p.locator('.resultados a', { hasText: sale }).first();
        ok(`${cat}: encuentra ${busca}`, await r.waitFor({ timeout: 5000 }).then(() => true, () => false), (await p.locator('.resultados b').allInnerTexts()).slice(0, 4).join(' | '));
        await r.click();
        await p.locator('.ficha h2').waitFor({ timeout: 10000 });
        ok(`${cat}: abre su ficha`, sale.test(await p.locator('.ficha').innerText()), (await p.locator('.ficha .cabeza').innerText()).replace(/\s+/g, ' ').slice(0, 120));
      }),
    );
  },
  async peliculas() {
    const p = await abrir('#/peliculas/t/111161');
    await p.locator('.ficha .sinopsis').waitFor({ timeout: 20000 });
    await p.locator('.ficha').getByRole('button', { name: 'Ya la vi' }).click();
    ok('marca una película como vista', Object.values(await lista(p))[0]?.estado === 'completado', JSON.stringify(Object.values(await lista(p))[0]));
    ok('sin contador de episodios', (await p.locator('.ficha').getByRole('button', { name: 'Sumar un episodio' }).count()) === 0);
    await p.keyboard.press('Escape');
    await p.getByRole('link', { name: /Mi lista/ }).click();
    await p.locator('.milista li').first().waitFor({ timeout: 5000 }).catch(() => {});
    ok('la película está en Mi lista', (await p.locator('.milista li').count()) === 1, (await p.locator('.segmentos').innerText()).replace(/\s+/g, ' '));
    const q = await abrir('#/series/t/903747');
    await q.locator('.ficha .sinopsis').waitFor({ timeout: 20000 });
    ok('enlace directo con sinopsis en español', (await q.locator('.sinopsis').getAttribute('lang')) === 'es' && (await q.locator('.parecidos li').count()) > 3, (await q.locator('.parecidos li').allInnerTexts()).join(', '));
    ok('serie con sus notas', /IMDb/.test(await q.locator('.calificaciones').innerText()), (await q.locator('.calificaciones').innerText()).replace(/\s+/g, ' ').slice(0, 160));
  },
  // Todo se alcanza con un mouse normal, que no se mueve de lado.
  async filas() {
    const p = await abrir('#/anime');
    const fila = p.locator('.pronto ul');
    const donde = () => fila.evaluate((e) => [Math.round(e.scrollLeft), e.scrollWidth - e.clientWidth]);
    const quieta = async () => { for (let a = -1, b = 0; a !== b; ) { a = b; await p.waitForTimeout(250); [b] = await donde(); } return donde(); };
    await fila.scrollIntoViewIfNeeded();
    const [antes, sigue] = ['Ver los anteriores', 'Ver los siguientes'].map((name) => p.getByRole('button', { name }));
    ok('Sale pronto empieza al principio', (await quieta())[0] === 0 && (await antes.isDisabled()) && !(await sigue.isDisabled()));
    await sigue.click();
    await p.waitForFunction(() => document.querySelector('.pronto ul').scrollLeft > 0, null, { timeout: 5000 }).catch(() => {});
    const [uno, tope] = await quieta();
    ok('la flecha avanza', uno > 200, `${uno} de ${tope}`);
    for (let i = 0; i < 12 && !(await sigue.isDisabled()); i++) { await sigue.click(); await quieta(); }
    ok('las flechas llegan al último', (await quieta())[0] >= tope - 4 && (await sigue.isDisabled()), (await donde()).join(' de '));
    ok('el último se ve entero', await fila.evaluate((e) => e.lastElementChild.getBoundingClientRect().right <= e.getBoundingClientRect().right - 40));
    for (let i = 0; i < 12 && !(await antes.isDisabled()); i++) { await antes.click(); await quieta(); }
    ok('y vuelven al primero', (await quieta())[0] <= 4);
    const c = await fila.boundingBox();
    await p.mouse.move(c.x + 60, c.y + c.height - 7);
    await p.mouse.down();
    await p.mouse.move(c.x + 360, c.y + c.height - 7, { steps: 8 });
    await p.mouse.up();
    ok('la barra se arrastra', (await quieta())[0] > 200, (await donde()).join(' de '));
    // Ninguna otra fila puede esconder algo de lado sin barra a la vista.
    const ocultas = [];
    for (const cat of ['anime', 'drama', 'peliculas', 'series']) for (const w of [1920, 1280, 1000, 800, 700, 560]) {
      await p.setViewportSize({ width: w, height: 800 });
      await p.evaluate((h) => (location.hash = h), `#/${cat}`);
      await p.waitForSelector('.tier .poster:not(.hueso)');
      ocultas.push(...(await p.evaluate(([cat, w]) => [...document.querySelectorAll('body *')].filter((e) => e.scrollWidth > e.clientWidth + 1 && e.clientWidth && /auto|scroll/.test(getComputedStyle(e).overflowX) && getComputedStyle(e).scrollbarWidth === 'none').map((e) => `${cat} ${w} ${e.className || e.parentElement.className}`), [cat, w])));
    }
    ok('no hay más filas que solo se muevan con trackpad', !ocultas.length, ocultas.join(', '));
    await p.setViewportSize({ width: 1280, height: 900 });
    const menus = await p.locator('.filtros select').evaluateAll((l) => l.map((e) => { const s = getComputedStyle(e); return s.appearance === 'none' && s.backgroundImage.startsWith('url') && parseFloat(s.paddingRight) >= 34 && s.backgroundColor !== 'rgba(0, 0, 0, 0)'; }));
    ok('los menús tienen la flecha separada del borde', menus.length === 4 && menus.every(Boolean), `${menus.length} menús`);
    await p.locator('.pestanas').getByRole('link', { name: 'Tabla' }).click();
    await p.waitForSelector('.tabla');
    const tabla = await p.evaluate(() => scrollY);
    await p.locator('.pestanas').getByRole('link', { name: 'Tier list' }).click();
    await p.waitForSelector('.cartel');
    ok('volver a la tier list muestra la lista', tabla === 0 && (await p.evaluate(() => Math.abs(document.querySelector('.pestanas').getBoundingClientRect().top) < 2)));
  },
  // Cada vez que se entra sale un título distinto, de cualquier tier.
  async azar() {
    await Promise.all(['anime', 'drama', 'peliculas', 'series'].map(async (cat) => {
      const p = await abrir(`#/${cat}`);
      const sale = async () => { await p.waitForSelector('.cartel h2'); return p.locator('.cartel h2').innerText(); };
      const l = [await sale()];
      for (let i = 0; i < 7; i++) {
        await p.reload();
        l.push(await sale());
      }
      ok(`${cat}: al entrar ocho veces salen ocho distintos`, new Set(l).size === 8, l.map((x) => x.replace(/^¿Veo |\?$/g, '')).join(' | '));
      const tiers = {};
      for (let i = 0; i < 60; i++) {
        const g = await p.locator('.cartel .respuesta span').innerText();
        tiers[g] = (tiers[g] ?? 0) + 1;
        await p.getByRole('button', { name: 'Otra sugerencia' }).click();
      }
      ok(`${cat}: salen de cualquier tier, no solo los mejores`, Object.keys(tiers).length >= 3 && (tiers.B ?? 0) + (tiers.C ?? 0) + (tiers.D ?? 0) >= 10, JSON.stringify(tiers));
    }));
  },
  // El sonido, sin que la prueba toque nada: para Chrome, lo que ejecuta Playwright cuenta como un clic, así que se escucha desde dentro.
  async sonido() {
    const libre = await chromium.launch({ headless: true, channel: 'chrome', args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
    await Promise.all([
      (async () => {
        const { p, e, hasta } = await escuchar(libre);
        ok('con permiso del navegador, suena solo', await hasta((x) => x.ve && x.suena, 70000), JSON.stringify(e));
        await p.waitForTimeout(3000);
        ok('y sigue corriendo, sin sonido suelto ni avisos', e.corre && e.suena && e.suelto <= 3 && !e.parones && !e.aviso, JSON.stringify(e));
      })(),
      (async () => {
        const { p, e, hasta } = await escuchar(nav);
        ok('sin permiso, corre mudo y avisa', await hasta((x) => x.ve && x.corre && !x.suena && /clic/.test(x.aviso), 70000), JSON.stringify(e));
        await p.waitForTimeout(3000);
        ok('sin detenerse', e.corre && !e.parones);
        await p.mouse.click(1240, 330);
        ok('con un clic en cualquier parte, suena', await hasta((x) => x.corre && x.suena && !x.aviso, 5000), JSON.stringify(e));
        await p.getByRole('button', { name: 'Quitar sonido' }).click();
        ok('el botón lo calla', await hasta((x) => x.corre && !x.suena, 4000));
      })(),
      (async () => {
        const { p, hasta } = await escuchar(nav);
        await hasta((x) => x.ve && x.corre, 70000);
        await p.locator('.mandos .sonido').click();
        ok('el primer clic en el propio botón también lo enciende', await hasta((x) => x.corre && x.suena, 5000));
      })(),
    ]);
    await libre.close();
  },
  // Al terminar un tráiler sigue otro título, y con las flechas se vuelve a los que ya salieron.
  async seguidos() {
    await Promise.all(['anime', 'peliculas'].map(async (cat) => {
      const { p, e, hasta } = await escuchar(nav, `#/${cat}`);
      const titulo = () => p.locator('.cartel h2').innerText();
      const video = () => p.locator('.fondo-video iframe').getAttribute('src').then((u) => u.slice(39, 50));
      const [atras, adelante] = ['Sugerencia anterior', 'Sugerencia siguiente'].map((name) => p.getByRole('button', { name }));
      const seOye = (ms = 70000) => hasta((x) => x.ve && x.corre && x.suena, ms);
      await hasta((x) => x.ve && x.corre, 70000);
      ok(`${cat}: al entrar no hay anterior`, await atras.isDisabled());
      await p.mouse.click(1240, 330);
      await seOye(5000);
      const vistos = [[await titulo(), await video()]];
      for (const vez of ['uno', 'otro']) {
        e.suelto = 0;
        const dura = await p.frames().find((x) => /youtube/.test(x.url())).evaluate(() => document.querySelector('video').duration);
        await p.evaluate((s) => document.querySelector('.fondo-video iframe').contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'seekTo', args: [s, true] }), '*'), dura - 5);
        const paso = await p.waitForFunction((t) => document.querySelector('.cartel h2').innerText !== t, vistos.at(-1)[0], { timeout: 25000 }).then(() => true, () => false);
        Object.assign(e, { ve: false, suena: false });
        await p.waitForTimeout(500);
        ok(`${cat}: al terminar ${vez}, sigue otro título con sonido y sin tocar nada`, paso && (await seOye()) && e.suelto <= 3, `${await titulo()} ${JSON.stringify(e)}`);
        vistos.push([await titulo(), await video()]);
      }
      const esta = async (n) => { await p.waitForTimeout(500); return (await titulo()) === vistos[n][0] && (await video()) === vistos[n][1]; };
      await atras.click();
      ok(`${cat}: la flecha vuelve al anterior`, (await esta(1)) && (await seOye()), await titulo());
      await atras.click();
      ok(`${cat}: y al primero`, (await esta(0)) && (await atras.isDisabled()), await titulo());
      await adelante.click();
      await adelante.click();
      ok(`${cat}: la otra flecha adelanta por los mismos`, await esta(2), await titulo());
      await adelante.click();
      await p.waitForTimeout(500);
      const nuevo = await titulo();
      ok(`${cat}: y después del último saca uno nuevo`, !vistos.some(([t]) => t === nuevo), nuevo);
      await p.locator('.pestanas').getByRole('link', { name: 'Tabla' }).click();
      await p.waitForSelector('.tabla');
      await p.locator('.pestanas').getByRole('link', { name: 'Tier list' }).click();
      await p.waitForSelector('.cartel h2');
      await p.evaluate(() => scrollTo(0, 0));
      await atras.click();
      await p.waitForTimeout(300);
      ok(`${cat}: recuerda los anteriores al volver de otra pestaña`, (await titulo()) === nuevo, await titulo());
    }));
  },
  // Lo que sigue usa respuestas simuladas: votos que cambian, un episodio que sale y una cuenta de AniList conectada.
  async vivo() {
    const ctx = await nav.newContext({ viewport: { width: 1280, height: 900 } });
    const p = await ctx.newPage();
    let id;
    await p.route('https://graphql.anilist.co/', async (r) => {
      const res = await r.fetch();
      const j = await res.json();
      for (const m of j.data?.Page?.media ?? []) {
        if (m.averageScore >= 80 || m.averageScore < 76 || id) continue;
        id = m.id;
        m.averageScore = 97;
        m.stats.scoreDistribution.at(-1).amount += 5000;
      }
      await r.fulfill({ response: res, json: j });
    });
    await p.goto(BASE + '#/anime');
    await p.waitForSelector('.tier .poster:not(.hueso)');
    const tierDe = () => p.evaluate((i) => document.querySelector(`[data-clave="a:${i}"]`)?.closest('.tier').className, id);
    await p.locator('.vivo strong').waitFor({ timeout: 25000 });
    ok('muestra los votos nuevos', /\+5,000 votos/.test(await p.locator('.vivo').innerText()), await p.locator('.vivo').innerText());
    ok('el título sube de tier solo', /tS|tA/.test((await tierDe()) ?? ''), `${id}: ${await tierDe()}`);
  },
  async avisos() {
    const ctx = await nav.newContext({ viewport: { width: 1280, height: 900 } });
    const p = await ctx.newPage();
    await p.route('https://graphql.anilist.co/', (r) => r.abort());
    await p.route('**/data/anime.json*', async (r) => {
      const res = await r.fetch();
      const j = await res.json();
      Object.assign(j.titulos.find((t) => t.id === 21), { prox: { ep: 1181, at: Math.floor(Date.now() / 1000) + 8 } });
      await r.fulfill({ response: res, json: j });
    });
    await p.addInitScript(() => localStorage.setItem('lo-veo:lista', JSON.stringify({ 'a:21': { clave: 'a:21', estado: 'viendo', progreso: 1180, nota: 0, cambio: 1, t: 'ONE PIECE', img: '', eps: null } })));
    await p.goto(BASE + '#/anime/lista');
    await p.locator('.mensaje p').waitFor({ timeout: 50000 });
    ok('avisa al salir un episodio', /ONE PIECE: ya salió el episodio 1181/.test(await p.locator('.mensaje p').innerText()), await p.locator('.mensaje p').innerText());
    ok('dice cuando la fuente no responde', /Sin respuesta/.test(await p.locator('.vivo').innerText()));
  },
  async conectar() {
    const ctx = await nav.newContext({ viewport: { width: 1280, height: 900 } });
    const p = await ctx.newPage();
    const enviados = [];
    await p.route('https://graphql.anilist.co/', async (r) => {
      const b = r.request().postDataJSON();
      const auth = r.request().headers().authorization;
      if (b.query.includes('Viewer')) return r.fulfill({ json: { data: { Viewer: { name: 'prueba' } } } });
      if (b.query.includes('MediaListCollection')) return r.fulfill({ json: { data: { MediaListCollection: { lists: [{ entries: [{ status: 'CURRENT', progress: 5, score: 0, updatedAt: 1, media: { id: 21, idMal: 21, episodes: null, title: { english: 'ONE PIECE' }, coverImage: { large: '' } } }] }] } } } });
      if (b.query.startsWith('mutation')) {
        enviados.push({ ...b.variables, auth });
        return r.fulfill({ json: { data: { SaveMediaListEntry: { id: 1 } } } });
      }
      return r.continue();
    });
    await p.goto(`${BASE}#access_token=llave-de-prueba&token_type=Bearer&expires_in=3600`);
    await p.waitForSelector('.milista li', { timeout: 15000 });
    ok('vuelve de AniList con la lista', (await p.evaluate(() => location.hash)) === '#/anime/lista');
    const mas = p.locator('.milista').getByRole('button', { name: /Sumar un episodio/ });
    await mas.click();
    await mas.click();
    await p.waitForTimeout(2000);
    ok('envía un solo cambio a AniList', enviados.length === 1 && enviados[0].p === 7 && enviados[0].s === 'CURRENT' && enviados[0].auth === 'Bearer llave-de-prueba', JSON.stringify(enviados));
  },
};
// node pruebas/flujos.mjs [nombre...]: las que se nombren, o todas.
const cuales = process.argv.slice(2);
for (const [n, f] of Object.entries(pruebas)) {
  if (cuales.length && !cuales.includes(n)) continue;
  await f().catch((e) => ok(n, false, e.message.split('\n').slice(0, 3).join(' ')));
}
await nav.close();
console.log(mal ? `${mal} pruebas fallaron` : 'todo bien');
process.exit(mal ? 1 : 0);
