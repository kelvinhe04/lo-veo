# ¿Lo veo?

Tier lists de anime, C-dramas, películas y series con los votos de la gente, para decidir qué ver: si ya está completo, cuándo sale el próximo episodio, dónde verlo gratis y por dónde vas tú.

**[kelvinhe04.github.io/lo-veo](https://kelvinhe04.github.io/lo-veo/)**

## Qué hace

- **Cuatro categorías separadas**: anime, C-drama, películas y series, cada una con su tier list, tabla, calendario y lista personal.
- **Catálogos completos.** En anime, todo lo que más de mil personas tienen en su lista de AniList. En películas y series, todo lo que tiene en IMDb los votos que hacen falta para una nota (800 y 500). En C-drama, todo lo chino, taiwanés y de Hong Kong que hay en MyDramaList desde 1970. Lo que no llega a eso se encuentra igual desde el buscador. Dentro de cada tier van primero los más conocidos, y se puede cambiar a la mejor nota primero.
- **Votos al día.** En anime y C-drama se vuelven a leer mientras la página está abierta, y un título cambia de tier cuando su nota cruza el corte. En películas y series cambian una vez al día, que es cuando IMDb publica los suyos.
- **Tráiler en la portada.** Cada vez que se entra sale un título al azar, de cualquier tier, con su tráiler a pantalla completa detrás. Suena desde el principio si el navegador lo permite; si no, con el primer clic o tecla en la página. Al terminar sigue con otro título, y con las flechas se vuelve a los que ya salieron. Tiene botones para pausarlo y quitarle el sonido. Se asoma cuando YouTube esconde sus controles, se agranda para dejar fuera las franjas negras y se detiene cuando no está a la vista. Las reglas de YouTube piden no poner nada encima de su reproductor; si un tráiler falla pasa a otra sugerencia, y si YouTube los bloquea todos queda la imagen.
- **Ver gratis.** Episodios de canales oficiales de YouTube y clásicos de Internet Archive se reproducen dentro de la página. Lo que está gratis en otros servicios (Pluto TV, Plex, ViX, Viki…) lleva enlace directo al título, según el país. Solo entran fuentes con permiso para pasar cada título.
- **Completo o en emisión.** Cada póster dice si ya terminó o cuánto falta para el próximo episodio. La ficha añade cada cuánto sale y cuándo terminaría.
- **Avisos.** Notificaciones con la página abierta y archivo `.ics` para que tu calendario te avise aunque esté cerrada.
- **Progreso.** Episodios vistos, notas y tu propia tier list. Se guarda en el navegador, con copia de seguridad.
- **Otras cuentas.** Importa de AniList, Kitsu, MyDramaList y MyAnimeList; guarda en AniList lo que marques y exporta para MyAnimeList.

La barra de desplazamiento es un mapa de la tier list, y el puntero lleva al lado la nota de lo que señala. En el pie de la página se puede volver al puntero normal.

## De dónde salen los datos

| Página | Qué aporta | Cómo se lee |
| --- | --- | --- |
| AniList | Notas, votos, estados, horarios y foros de anime | API oficial, cada minuto desde el navegador |
| Kitsu | Segunda opinión de anime | API oficial, cada tres minutos |
| MyAnimeList | Tercera opinión de anime | [Jikan](https://jikan.moe), cuando está disponible |
| MyDramaList | Notas, votos, horarios y reseñas de C-dramas | [Kuryana](https://github.com/tbdsux/kuryana), servicio no oficial, un título cada 7 segundos |
| Bangumi y TVmaze | Segunda opinión de C-dramas; episodios de series | API oficial, una vez al día o menos |
| IMDb | Catálogo completo, notas y votos de películas y series | [Archivos públicos](https://developer.imdb.com/non-commercial-datasets/) para uso personal y no comercial, una vez al día |
| JustWatch | Catálogo, imágenes, TMDB, Rotten Tomatoes y dónde se ve cada título en diez países | La API de su propia página, que no está documentada, una vez al día |
| Cinemeta y YouTube | Tráilers de la portada, comprobando que se puedan ver fuera de YouTube | API pública y página de inserción, una vez al mes por título |
| Wikidata | País y título en español de lo que JustWatch no trae | API oficial, solo por los títulos nuevos |
| Wikidata e Internet Archive | Películas de dominio público en Estados Unidos | API oficial, una vez al día |
| Cinemeta | Tráilers, dirección y títulos que no están en la lista | Al abrir una ficha |

GitHub Actions recolecta varias veces al día (`tools/recolectar.mjs`), guarda el resultado y una foto diaria de las notas en la rama `datos`, y publica la página.

Cada categoría tiene dos partes. La primera (`anime.json`, `peliculas.json`…) es lo que se ve al entrar y se revisa seguido. La segunda (`anime-mas.json`, `peliculas-mas-0.json`…) es el resto del catálogo: la página la trae dos segundos después y se renueva por turnos. Los votos de cada drama solo están en su ficha, y MyDramaList se lee a través de un servicio pequeño, así que un drama poco conocido puede tardar unas horas en pasar de «Sin votos suficientes» a su tier.

Las listas de YouTube están en `datos/youtube.json` y se renuevan a mano con `node tools/youtube.mjs`: busca en canales oficiales y descarta las listas que no traen episodios completos.

A los servidores de GitHub YouTube no les dice si un tráiler se deja insertar en otra página. `node tools/revisar-trailers.mjs`, corrido desde una conexión de casa, busca los que falten y anota en `datos/trailers-no-corren.json` los que no, para que el recolector busque otro.

## Usarlo en local

```
npm install
npm run datos    # la primera vez tarda unos veinte minutos
npm run dev
```

`node tools/recolectar.mjs anime`, `drama` o `cine` recolectan solo esa parte.

Pruebas en headless, con `npm run build` y `npm run preview` corriendo:

```
node pruebas/flujos.mjs              # todas
node pruebas/flujos.mjs gratis vivo  # algunas
```
