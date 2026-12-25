import { effect } from '@preact/signals';
import { render } from 'preact';
import '@fontsource-variable/anybody/wdth.css';
import '@fontsource-variable/mona-sans/wght.css';
import './estilos.css';
import { App } from './ui/app';
import { CATEGORIAS } from './categorias';
import { recibirAniList, sincronizar } from './cuentas';
import { cargar, cargarDonde, cargarHistorial, iniciarLectura } from './datos';
import { ruta } from './estado';
import { vigilar } from './lista';
import { iniciarPista } from './pista';
import { iniciarPuntero } from './puntero';

sincronizar();
void recibirAniList();
render(<App />, document.getElementById('app')!);
iniciarPista();
iniciarPuntero();
cargarDonde();

// Primero lo que se está mirando; las otras categorías llegan después, para la búsqueda y los avisos.
effect(() => void cargar(ruta.value.cat));
void cargar(ruta.value.cat).then(async () => {
  iniciarLectura();
  await Promise.allSettled(CATEGORIAS.map((c) => cargar(c.id)));
  vigilar();
  for (const c of CATEGORIAS) void cargarHistorial(c.id);
});
