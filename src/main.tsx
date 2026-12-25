import { render } from 'preact';
import '@fontsource-variable/reddit-sans';
import '@fontsource/dela-gothic-one/latin-400.css';
import './estilos.css';
import { App } from './ui/app';
import { recibirAniList, sincronizar } from './cuentas';
import { cargar, cargarHistorial, iniciarLectura } from './datos';
import { vigilar } from './lista';

sincronizar();
void recibirAniList();
render(<App />, document.getElementById('app')!);

void Promise.all([cargar('anime'), cargar('drama')]).then(() => {
  vigilar();
  iniciarLectura();
  void cargarHistorial('anime');
  void cargarHistorial('drama');
});
