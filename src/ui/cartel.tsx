import { computed, useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { trailerDe } from '../datos';
import { claveDe, completoAqui, deCategoria, donde, enlaceTitulo, esGratis, pais, seVeAqui } from '../estado';
import { lista } from '../lista';
import { nota, tier } from '../puntaje';
import { veredicto } from '../veredicto';
import type { Titulo } from '../tipos';
import { verAlAbrir } from './ficha';
import { Pantalla, rotos } from './pantalla';
import { Icono } from './piezas';

/** Lo que corre en la pantalla: el tráiler, o la lista oficial de episodios si no hay. */
function videoDe(t: Titulo): string | undefined {
  // Si ya fallaron tres, en esta red YouTube no funciona: se queda la imagen y no se sigue probando.
  if (rotos.value.size >= 3) return undefined;
  const clave = claveDe(t);
  // Un tráiler revisado que no sirvió viene como null; sin revisar, vale el de AniList.
  const id = clave in trailerDe.value ? trailerDe.value[clave][0] : t.tra;
  const lista = seVeAqui(clave).find((a) => a.l)?.l;
  return [id, lista].find((x): x is string => !!x && !rotos.value.has(x));
}

/** Buenos candidatos para hoy: los mejores que la persona no ha visto, con lo gratis y lo reciente por delante. */
const candidatos = computed((): Titulo[] => {
  const mia = lista.value;
  const anio = new Date().getFullYear();
  return deCategoria.value
    .filter((t) => t.fondo && t.est !== 'proximo' && ['S', 'A'].includes(tier(t)) && !['completado', 'abandonado'].includes(mia[claveDe(t)]?.estado))
    .map((t) => [t, (videoDe(t) ? 1 : 0) + nota(t)! + (esGratis(claveDe(t)) ? 0.35 : 0) + (anio - Number(t.ini?.slice(0, 4)) <= 1 ? 0.5 : 0) + Math.log10(t.pop + 1) / 8] as const)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 60)
    .map(([t]) => t);
});

const posterGrande = (u: string) => u.replace('/cover/medium/', '/cover/large/').replace(/(mydramalist\.com\/\w+_4)c/, '$1f').replace('/s332/', '/s718/');

/** La pregunta de la página, hecha con un título concreto y ya respondida. */
export function Cartel() {
  const elegida = useSignal<{ clave: string; vistas: string[] } | null>(null);
  const l = candidatos.value;
  const fija = l.find((x) => claveDe(x) === elegida.value?.clave);
  // Si a la sugerencia que salió sola no le corre el tráiler, le toca a la siguiente. La que pidió la persona se queda.
  const sirve = fija && (elegida.value!.vistas.length > 0 || videoDe(fija) || !videoDe(l[0]));
  const actual = (sirve ? fija : l[0]) as Titulo | undefined;
  const sale = actual && claveDe(actual);
  // Los datos llegan por partes: una vez que la sugerencia se asienta, lo que llegue después no la cambia.
  useEffect(() => {
    if (!sale || elegida.value?.vistas.length) return;
    const r = setTimeout(() => (elegida.value = { clave: sale, vistas: [] }), 1500);
    return () => clearTimeout(r);
  }, [sale]);
  if (!actual) return <section class="cartel vacia" aria-hidden="true" />;
  const t = actual;
  const clave = claveDe(t);
  const v = veredicto(t);
  const g = tier(t);
  const plataforma = donde.value[clave]?.g?.[0];
  const aqui = completoAqui(clave);
  const video = videoDe(t);
  const otra = () => {
    const vistas = [...(elegida.value?.vistas ?? []), clave].slice(-Math.min(30, l.length - 1));
    const quedan = l.filter((x) => !vistas.includes(claveDe(x)));
    elegida.value = { clave: claveDe(quedan[Math.floor(Math.random() * quedan.length)] ?? l[0]), vistas };
  };
  // Un nombre corto se escribe ancho y uno largo se angosta, para que todos llenen parecido.
  const largo = t.t.length + 7;
  const ancho = Math.round(Math.max(68, Math.min(140, 175 - largo * 2.4)));
  return (
    <section class="cartel" aria-label="Sugerencia">
      <picture key={t.fondo}>
        {/* En un teléfono una imagen ancha se recorta hasta no reconocerse: ahí va el póster. */}
        <source media="(max-width: 760px)" srcset={posterGrande(t.img)} />
        <img class="telon" src={t.fondo} alt="" fetchpriority="high" />
      </picture>
      <div class="pregunta" key={clave}>
        <h2 style={{ fontStretch: `${ancho}%` }}>¿Veo {t.t}?</h2>
        <p class="respuesta"><span class={`t${g}`}>{g}</span>{v.si}.</p>
        <p class="porque">{v.porque}</p>
        <p class="acciones">
          {aqui ? (
            <a class="boton" href={enlaceTitulo(t)} onClick={() => (verAlAbrir.value = clave)}><Icono n="ver" />Ver gratis aquí</a>
          ) : plataforma ? (
            <a class="boton" href={plataforma[1]} target="_blank" rel="noopener noreferrer" key={pais.value}><Icono n="ver" />Ver gratis en {plataforma[0]}</a>
          ) : null}
          <a class={`boton${aqui || plataforma ? ' suave' : ''}`} href={enlaceTitulo(t)}>Abrir la ficha</a>
          <button class="boton suave" onClick={otra}><Icono n="otra" />Otra sugerencia</button>
        </p>
      </div>
      {video && <Pantalla key={video} video={video} t={t} />}
    </section>
  );
}
