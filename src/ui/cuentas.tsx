import { useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import {
  clientId, conectarAniList, desconectarAniList, direccion, exportarMal, guardarCopia, importarAniList, importarKitsu, importarMal, importarMdl, restaurarCopia, sesion,
} from '../cuentas';
import { avisar, cuentasAbiertas } from '../estado';
import { Icono } from './piezas';

function PorUsuario({ id, pagina, accion }: { id: string; pagina: string; accion: (u: string) => Promise<string> }) {
  const ocupado = useSignal(false);
  const res = useSignal<{ bien: boolean; t: string } | null>(null);
  const enviar = async (e: Event) => {
    e.preventDefault();
    const u = (new FormData(e.currentTarget as HTMLFormElement).get('u') as string).trim();
    if (!u) return;
    ocupado.value = true;
    res.value = null;
    try {
      res.value = { bien: true, t: await accion(u) };
    } catch (x) {
      res.value = { bien: false, t: (x as Error).message };
    }
    ocupado.value = false;
  };
  return (
    <form class="usuario" onSubmit={enviar}>
      <label for={id}>Tu usuario de {pagina}</label>
      <div>
        <input id={id} name="u" autocomplete="off" spellcheck={false} />
        <button class="boton" disabled={ocupado.value}>{ocupado.value ? 'Importando' : 'Importar'}</button>
      </div>
      {res.value && <p class={res.value.bien ? 'bien' : 'mal'} role="status">{res.value.t}</p>}
    </form>
  );
}

function Archivo({ texto, tipos, accion }: { texto: string; tipos: string; accion: (f: File) => Promise<string> }) {
  const elegir = async (e: Event) => {
    const i = e.currentTarget as HTMLInputElement;
    const f = i.files?.[0];
    if (!f) return;
    try {
      avisar(await accion(f));
    } catch (x) {
      avisar((x as Error).message);
    }
    i.value = '';
  };
  return (
    <label class="boton suave archivo">
      {texto}
      <input type="file" accept={tipos} onChange={elegir} />
    </label>
  );
}

export function Cuentas() {
  const ref = useRef<HTMLDialogElement>(null);
  const abierto = cuentasAbiertas.value;
  useEffect(() => {
    const d = ref.current!;
    if (abierto && !d.open) d.showModal();
    if (!abierto && d.open) d.close();
  }, [abierto]);
  const cerrar = () => (cuentasAbiertas.value = false);
  return (
    <dialog class="cuentas" ref={ref} aria-label="Cuentas" onClose={cerrar} onClick={(e) => e.target === ref.current && cerrar()}>
      <div class="hoja">
        <button class="redondo cerrar" aria-label="Cerrar" onClick={cerrar}><Icono n="cerrar" /></button>
        <h2>Conectar con otras páginas</h2>
        <p>Trae lo que ya viste. Si un título está en los dos lados, se queda el que va más adelante.</p>

        <section>
          <h3>AniList</h3>
          <PorUsuario id="u-anilist" pagina="AniList" accion={(u) => importarAniList(u, sesion.value?.token)} />
          {sesion.value ? (
            <p>
              Conectado como <strong>{sesion.value.nombre}</strong>. Cada episodio que marques aquí se guarda también allá.{' '}
              <button class="enlace" onClick={desconectarAniList}>Desconectar</button>
            </p>
          ) : (
            <details>
              <summary>Que lo que marque aquí se guarde también en AniList</summary>
              <ol>
                <li>
                  Entra a <a href="https://anilist.co/settings/developer" target="_blank" rel="noopener noreferrer">anilist.co/settings/developer</a> y crea un cliente con el nombre que quieras.
                </li>
                <li>En "Redirect URL" pega esta dirección: <code>{direccion}</code></li>
                <li>Copia aquí el "Client ID" que te da. Es un número y no es secreto.</li>
              </ol>
              <form
                class="usuario"
                onSubmit={(e) => {
                  e.preventDefault();
                  const v = new FormData(e.currentTarget).get('c') as string;
                  if (/^\d+$/.test(v.trim())) conectarAniList(v);
                  else avisar('El Client ID es solo números.');
                }}
              >
                <label for="c-anilist">Client ID</label>
                <div>
                  <input id="c-anilist" name="c" inputMode="numeric" defaultValue={clientId.value} autocomplete="off" />
                  <button class="boton">Conectar</button>
                </div>
              </form>
            </details>
          )}
        </section>

        <section>
          <h3>MyAnimeList</h3>
          <p>
            MyAnimeList no deja que una página como esta escriba en tu cuenta, así que se hace con su archivo de lista. Bájalo de{' '}
            <a href="https://myanimelist.net/panel.php?go=export" target="_blank" rel="noopener noreferrer">su página de exportación</a>.
          </p>
          <p class="acciones">
            <Archivo texto="Importar archivo" tipos=".xml,.gz" accion={importarMal} />
            <button class="boton suave" onClick={exportarMal}>Exportar para MyAnimeList</button>
          </p>
        </section>

        <section>
          <h3>Kitsu</h3>
          <PorUsuario id="u-kitsu" pagina="Kitsu" accion={importarKitsu} />
        </section>

        <section>
          <h3>MyDramaList</h3>
          <p>Para tus C-dramas. Solo se puede leer: MyDramaList no permite guardar cambios desde afuera.</p>
          <PorUsuario id="u-mdl" pagina="MyDramaList" accion={importarMdl} />
        </section>

        <section>
          <h3>Copia de seguridad</h3>
          <p>Tu lista vive en este navegador. Guarda una copia para pasarla a otro dispositivo.</p>
          <p class="acciones">
            <button class="boton suave" onClick={guardarCopia}>Guardar copia</button>
            <Archivo texto="Restaurar copia" tipos=".json" accion={restaurarCopia} />
          </p>
        </section>
      </div>
    </dialog>
  );
}
