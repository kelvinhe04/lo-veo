import { computed, effect, signal } from '@preact/signals';
import { avisar, claveDe, guardarLocal, leerLocal, minuto, titulos } from './estado';
import { nombreEp } from './texto';
import type { Entrada, EstadoLista, Titulo } from './tipos';

export const ESTADOS: Record<EstadoLista, string> = {
  viendo: 'Viendo',
  pendiente: 'Pendiente',
  completado: 'Completado',
  pausado: 'En pausa',
  abandonado: 'Abandonado',
};

export const lista = signal<Record<string, Entrada>>(leerLocal('lista', {}));
effect(() => guardarLocal('lista', lista.value));
addEventListener('storage', (e) => {
  if (e.key === 'lo-veo:lista') lista.value = leerLocal('lista', {});
});

/** Se llama con cada cambio hecho a mano, para enviarlo a las cuentas conectadas. */
let alCambiar: (e: Entrada) => void = () => {};
export const escucharCambios = (f: (e: Entrada) => void) => (alCambiar = f);

const ahora = () => Math.floor(Date.now() / 1000);

export function anotar(t: Titulo, cambio: Partial<Pick<Entrada, 'estado' | 'progreso' | 'nota'>>): void {
  const clave = claveDe(t);
  const previa = lista.value[clave];
  const e: Entrada = {
    clave,
    estado: cambio.estado ?? previa?.estado ?? 'viendo',
    progreso: cambio.progreso ?? previa?.progreso ?? 0,
    nota: cambio.nota ?? previa?.nota ?? 0,
    cambio: ahora(),
    t: t.t,
    img: t.img,
    eps: t.eps,
    slug: t.slug,
    mal: t.mal,
  };
  const tope = t.eps ?? 99999;
  e.progreso = Math.max(0, Math.min(tope, Math.round(e.progreso) || 0));
  if (cambio.estado === 'completado' && t.eps) e.progreso = t.eps;
  // Ver el último episodio completa el título; avanzar en uno pendiente lo pasa a "viendo".
  if (cambio.progreso !== undefined && !cambio.estado) {
    if (t.eps && e.progreso === t.eps && t.est === 'completo') e.estado = 'completado';
    else if (e.progreso > 0 && (e.estado === 'pendiente' || e.estado === 'completado')) e.estado = 'viendo';
  }
  lista.value = { ...lista.value, [clave]: e };
  alCambiar(e);
}

export function quitar(clave: string): void {
  const previa = lista.value[clave];
  if (!previa) return;
  const { [clave]: _, ...resto } = lista.value;
  lista.value = resto;
  avisar(`"${previa.t}" salió de tu lista.`);
}

/** Suma entradas de otra página. Si ya existía, se queda la que va más adelante. */
export function mezclar(nuevas: Entrada[]): { agregadas: number; actualizadas: number } {
  const m = { ...lista.value };
  let agregadas = 0;
  let actualizadas = 0;
  for (const n of nuevas) {
    const p = m[n.clave];
    if (!p) {
      m[n.clave] = n;
      agregadas++;
    } else if (n.progreso > p.progreso || (n.nota && !p.nota) || (n.estado === 'completado' && p.estado !== 'completado')) {
      m[n.clave] = { ...p, ...n, progreso: Math.max(n.progreso, p.progreso), nota: p.nota || n.nota };
      actualizadas++;
    }
  }
  lista.value = m;
  return { agregadas, actualizadas };
}

/** Episodios ya emitidos que todavía no ve. */
export function sinVer(e: Entrada, t: Titulo | undefined): number {
  const salidos = t?.est === 'completo' ? t.eps : t?.emi;
  return e.estado === 'viendo' && salidos ? Math.max(0, salidos - e.progreso) : 0;
}

export const seguidos = computed(() => Object.values(lista.value).filter((e) => e.estado === 'viendo' || e.estado === 'pendiente'));

// ------------------------------------------------------------ avisos de episodio nuevo

export const permiso = signal<NotificationPermission | 'no'>('Notification' in window ? Notification.permission : 'no');
export async function pedirPermiso(): Promise<void> {
  if (!('Notification' in window)) return avisar('Este navegador no permite notificaciones. Usa el botón de calendario.');
  permiso.value = await Notification.requestPermission();
  avisar(
    permiso.value === 'granted'
      ? 'Listo: te avisaré cuando salga un episodio de lo que sigues, mientras esta página esté abierta.'
      : 'Las notificaciones quedaron bloqueadas. Puedes permitirlas en los ajustes del sitio.',
  );
}

/** Vigila lo que sigue la persona: avisa al salir un episodio y cuando una serie termina. */
export function vigilar(): void {
  const vistos = leerLocal<Record<string, { at?: number; ep?: string; est?: string }>>('avisos', {});
  effect(() => {
    const s = minuto.value;
    const mapa = titulos.value;
    let cambio = false;
    for (const e of seguidos.value) {
      const t = mapa.get(e.clave);
      if (!t) continue;
      const v = (vistos[e.clave] ??= {});
      const textos: string[] = [];
      if (v.at && v.at <= s) {
        textos.push(v.ep === 'estreno' ? 'Ya se estrenó' : `Ya salió el episodio ${v.ep}`);
        delete v.at;
        cambio = true;
      }
      if (t.prox && t.prox.at > s && t.prox.at !== v.at) {
        v.at = t.prox.at;
        v.ep = t.k === 'p' ? 'estreno' : nombreEp(t.prox);
        cambio = true;
      }
      if (v.est && v.est !== t.est && t.est === 'completo' && t.k !== 'p') textos.push('Ya está completo');
      if (v.est !== t.est) {
        v.est = t.est;
        cambio = true;
      }
      for (const x of textos) {
        avisar(`${t.t}: ${x.toLowerCase()}.`);
        if (permiso.value === 'granted') {
          try {
            new Notification(t.t, { body: x, icon: t.img, tag: `${e.clave}-${x}` });
          } catch {
            // Android solo acepta notificaciones desde un service worker; queda el aviso en la página.
          }
        }
      }
    }
    if (cambio) guardarLocal('avisos', vistos);
  });
}

// ------------------------------------------------------------ calendario .ics

const sello = (at: number) => new Date(at * 1000).toISOString().replace(/[-:]|\.\d{3}/g, '');
const escapar = (s: string) => s.replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n');
const doblar = (l: string) => l.replace(/(.{60})(?=.)/gu, '$1\r\n ');

export function descargarCalendario(l: Titulo[], nombre: string): boolean {
  const eventos: string[] = [];
  for (const t of l) {
    const p = t.prox;
    if (!p) continue;
    const poner = (ep: string, at: number, regla?: string) =>
      eventos.push(
        ['BEGIN:VEVENT', `UID:${claveDe(t)}-${ep}@lo-veo`, `DTSTAMP:${sello(ahora())}`, `DTSTART:${sello(at)}`,
          `DTEND:${sello(at + (t.dur ?? 30) * 60)}`, `SUMMARY:${escapar(`${t.t}: ${t.k === 'p' ? 'estreno' : regla ? 'episodio nuevo' : `episodio ${ep}`}`)}`,
          ...(regla ? [regla] : []), 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Episodio nuevo', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT',
        ].map(doblar).join('\r\n'),
      );
    const agenda = (t as Titulo & { ag?: Record<string, number> }).ag;
    if (agenda) {
      // Un aviso por tanda: muchos dramas estrenan dos o más episodios a la misma hora.
      const porHora = new Map<number, number[]>();
      for (const [ep, at] of Object.entries(agenda)) if (at > ahora()) porHora.set(at, [...(porHora.get(at) ?? []), Number(ep)]);
      for (const [at, eps] of porHora) poner(eps.length > 1 ? `${Math.min(...eps)} al ${Math.max(...eps)}` : String(eps[0]), at);
      if (porHora.size) continue;
    }
    const quedan = t.eps ? t.eps - p.ep + 1 : 12;
    poner(nombreEp(p), p.at, t.cad?.cada && quedan > 1 ? `RRULE:FREQ=DAILY;INTERVAL=${t.cad.cada};COUNT=${quedan}` : undefined);
  }
  if (!eventos.length) return false;
  descargar(`${nombre}.ics`, ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lo veo//ES', 'CALSCALE:GREGORIAN', ...eventos, 'END:VCALENDAR', ''].join('\r\n'), 'text/calendar');
  return true;
}

export function descargar(nombre: string, texto: string, tipo: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([texto], { type: tipo }));
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
