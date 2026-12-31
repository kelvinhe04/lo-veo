import { computed, useSignal } from '@preact/signals';
import { useLayoutEffect } from 'preact/hooks';
import { trailerDe } from '../datos';
import { claveDe, completoAqui, deCategoria, donde, enlaceTitulo, guardarLocal, leerLocal, pais, ruta, seVeAqui, titulos } from '../estado';
import { lista } from '../lista';
import { tier } from '../puntaje';
import { veredicto } from '../veredicto';
import type { Categoria, Titulo } from '../tipos';
import { verAlAbrir } from './ficha';
import { Pantalla, alguno, rotos } from './pantalla';
import { Icono } from './piezas';

/** Lo que corre en la pantalla: el tráiler, o la lista oficial de episodios si no hay. */
function videoDe(t: Titulo): string | undefined {
  // Si fallaron tres y no ha corrido ninguno, en esta red YouTube no funciona: se queda la imagen y no se sigue probando.
  if (rotos.value.size >= 3 && !alguno.value) return undefined;
  const clave = claveDe(t);
  // Un tráiler revisado que no sirvió viene como null; sin revisar, vale el de AniList.
  const id = clave in trailerDe.value ? trailerDe.value[clave][0] : t.tra;
  const lista = seVeAqui(clave).find((a) => a.l)?.l;
  return [id, lista].find((x): x is string => !!x && !rotos.value.has(x));
}

/** Lo que puede salir: cualquier título con nota que la persona no haya visto, esté en el tier que esté. Primero los que tienen video. */
const candidatos = computed((): Titulo[] => {
  const mia = lista.value;
  const l = deCategoria.value.filter((t) => t.fondo && t.est !== 'proximo' && tier(t) !== '-' && !['completado', 'abandonado'].includes(mia[claveDe(t)]?.estado));
  const conVideo = l.filter(videoDe);
  return conVideo.length ? conVideo : l;
});

// Los últimos que salieron en cada categoría, para que no se repitan al volver a entrar.
const RECUERDA = 100;
type Salidas = Partial<Record<Categoria, string[]>>;
function alAzar(cat: Categoria, l: Titulo[]): string {
  const salidas = leerLocal<Salidas>('salidas', {});
  const caben = Math.min(RECUERDA, Math.floor(l.length / 2));
  const ya = caben ? (salidas[cat] ?? []).slice(-caben) : [];
  const nuevos = l.filter((t) => !ya.includes(claveDe(t)));
  const clave = claveDe(nuevos[Math.floor(Math.random() * nuevos.length)]);
  guardarLocal('salidas', { ...salidas, [cat]: [...ya, clave] });
  return clave;
}

const posterGrande = (u: string) => u.replace('/cover/medium/', '/cover/large/').replace(/(mydramalist\.com\/\w+_4)c/, '$1f').replace('/s332/', '/s718/');

/** La pregunta de la página, hecha con un título concreto y ya respondida. */
export function Cartel() {
  const { cat } = ruta.value;
  const elegida = useSignal<{ clave: string; pedida: boolean } | null>(null);
  const l = candidatos.value;
  // Sale una al azar cada vez que se entra. Si a la que salió sola no le corre el tráiler, le toca a otra; la que pidió la persona se queda.
  const falta = l.length > 0 && !elegida.value?.pedida && !l.some((t) => claveDe(t) === elegida.value?.clave);
  useLayoutEffect(() => {
    if (falta) elegida.value = { clave: alAzar(cat, l), pedida: false };
  }, [falta, elegida.value?.clave]);
  const actual = elegida.value ? titulos.value.get(elegida.value.clave) : undefined;
  if (!actual) return <section class="cartel vacia" aria-hidden="true" />;
  const t = actual;
  const clave = claveDe(t);
  const v = veredicto(t);
  const g = tier(t);
  const plataforma = donde.value[clave]?.g?.[0];
  const aqui = completoAqui(clave);
  const video = videoDe(t);
  const otra = () => (elegida.value = { clave: alAzar(cat, l), pedida: true });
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
