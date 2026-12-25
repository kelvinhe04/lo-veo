# ¿Lo veo?

Tier list de anime y C-dramas con los votos de la gente en vivo, para decidir qué ver: si ya está completo, cuándo sale el próximo episodio, qué opina la gente y por dónde vas tú.

**[kelvinhe04.github.io/lo-veo](https://kelvinhe04.github.io/lo-veo/)**

## Qué hace

- **Dos mundos separados**, anime y C-drama, cada uno con su tier list, tabla, calendario y lista personal.
- **Votos en vivo.** Mientras la página está abierta se vuelven a leer los votos, y un título cambia de tier cuando su nota cruza el corte.
- **Completo o en emisión.** Cada póster dice si ya terminó o cuánto falta para el próximo episodio. La ficha añade cada cuánto sale y cuándo terminaría.
- **Avisos.** Notificaciones con la página abierta y archivo `.ics` para que tu calendario te avise aunque esté cerrada.
- **Progreso.** Episodios vistos, notas y tu propia tier list. Se guarda en el navegador, con copia de seguridad.
- **Otras cuentas.** Importa de AniList, Kitsu, MyDramaList y MyAnimeList; guarda en AniList lo que marques y exporta para MyAnimeList.

## De dónde salen los datos

| Página | Qué aporta | Cómo se lee |
| --- | --- | --- |
| AniList | Notas, votos, estados, horarios y foros de anime | API oficial, cada minuto desde el navegador |
| Kitsu | Segunda opinión de anime | API oficial, cada tres minutos |
| MyAnimeList | Tercera opinión de anime | [Jikan](https://jikan.moe), cuando está disponible |
| MyDramaList | Notas, votos, horarios y reseñas de C-dramas | [Kuryana](https://github.com/tbdsux/kuryana), servicio no oficial, un título cada 7 segundos |
| Bangumi y TVmaze | Segunda opinión de C-dramas | API oficial, una vez al día |

GitHub Actions recolecta todo cada media hora (`tools/recolectar.mjs`), guarda el resultado y una foto diaria de las notas en la rama `datos`, y publica la página.

## Usarlo en local

```
npm install
npm run datos    # la primera vez tarda unos diez minutos
npm run dev
```

Pruebas en headless, con `npm run build` y `npm run preview` corriendo:

```
node pruebas/flujos.mjs
```
