// Sonidos sintetizados con Web Audio (sin archivos): sirena de alerta, pitido por segundo y tono final.
// Los navegadores solo permiten sonar después de un toque del usuario: `activar()` se llama desde un botón.

let ctx: AudioContext | null = null;
export const RUTA_SIRENA = "/sonidos/alerta-sismica.mp3";

// La sirena grabada se reproduce con Web Audio (un búfer decodificado), NO con un elemento <audio>: así el teléfono no
// la trata como música y no aparece un reproductor en la barra de notificaciones ni en la pantalla de bloqueo.
let bufer: AudioBuffer | null = null;
let cargando: Promise<AudioBuffer | null> | null = null;
let fuente: AudioBufferSourceNode | null = null;
let pedida = 0;                    // para no arrancar una sirena que ya se detuvo mientras se cargaba

function cargarSirena(): Promise<AudioBuffer | null> {
  if (bufer) return Promise.resolve(bufer);
  if (!ctx) return Promise.resolve(null);
  const c = ctx;
  cargando ??= fetch(RUTA_SIRENA)
    .then((r) => r.arrayBuffer())
    .then((a) => c.decodeAudioData(a))
    .then((b) => (bufer = b))
    .catch(() => { cargando = null; return null; });
  return cargando;
}

/** Sirena grabada. Si todavía no está lista, suena la sintetizada mientras tanto. */
export function sirenaMp3() {
  if (!ctx || !maestro || ctx.state !== "running") return;
  detenerSirenaMp3();
  const yo = ++pedida;
  const tocar = (b: AudioBuffer) => {
    if (yo !== pedida || !ctx || !maestro) return;
    const f = ctx.createBufferSource();
    f.buffer = b;
    f.connect(maestro);
    f.onended = () => { if (fuente === f) fuente = null; };
    f.start();
    fuente = f;
  };
  if (bufer) tocar(bufer);
  else { sirena(4); void cargarSirena().then((b) => b && tocar(b)); }
}
export function detenerSirenaMp3() {
  pedida++;
  try { fuente?.stop(); } catch { /* ya terminó */ }
  fuente = null;
}
export const sirenaSonando = () => !!fuente;
let maestro: GainNode | null = null;

export function audioActivo() {
  return !!ctx && ctx.state === "running";
}

/**
 * Intenta dejar el audio listo SIN un toque. Chrome lo permite en apps instaladas y en sitios que la persona usa con
 * frecuencia; si el navegador no lo permite, el audio queda pendiente del primer toque (no hay forma de saltarse eso).
 */
export async function intentarAudioSinToque(): Promise<boolean> {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return false;
    ctx ??= new AC();
    if (!maestro) {
      maestro = ctx.createGain();
      maestro.gain.value = 0.9;
      maestro.connect(ctx.destination);
    }
    if (ctx.state !== "running") await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 400))]);
    if (ctx.state === "running") void cargarSirena();
    return ctx.state === "running";
  } catch {
    return false;
  }
}

/** Deja el audio listo dentro de un toque. Con `confirmar` suena un pitido corto (solo al activarlas a propósito). */
export async function activarAudio(confirmar = true): Promise<boolean> {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return false;
    ctx ??= new AC();
    if (!maestro) {
      maestro = ctx.createGain();
      maestro.gain.value = 0.9;
      maestro.connect(ctx.destination);
    }
    if (ctx.state !== "running") await ctx.resume();
    if (confirmar) tono(880, 0.08, 0.15);  // confirmación corta
    void cargarSirena();                    // se decodifica una vez y queda lista
    return ctx.state === "running";
  } catch {
    return false;
  }
}

function tono(frec: number, dur: number, vol = 0.5, inicio = 0, forma: OscillatorType = "square") {
  if (!ctx || !maestro) return;
  const t0 = ctx.currentTime + inicio;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = forma;
  o.frequency.setValueAtTime(frec, t0);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.01);
  g.gain.setValueAtTime(vol, t0 + dur - 0.02);
  g.gain.linearRampToValueAtTime(0, t0 + dur);
  o.connect(g).connect(maestro);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

/** Sirena de dos tonos alternados durante `segundos`. */
export function sirena(segundos = 4) {
  if (!ctx) return;
  for (let i = 0; i < segundos * 4; i++) tono(i % 2 ? 660 : 990, 0.24, 0.32, i * 0.25, "sawtooth");
}

/** Pitido de cuenta regresiva (más agudo en los últimos 3 segundos). */
export function pitido(urgente = false) {
  tono(urgente ? 1320 : 1040, 0.09, 0.3, 0, "square");
}

/** Notificación de aviso (no es la sirena de alerta): tres notas ascendentes, dos veces, brillantes y fuertes. */
export function notificacion() {
  if (!ctx || ctx.state !== "running") return;
  const notas = [784, 1047, 1568];                 // sol, do, sol: un llamado claro que no se confunde con la sirena
  for (const r of [0, 0.62]) notas.forEach((f, i) => {
    tono(f, 0.16, 0.42, r + i * 0.12, "square");
    tono(f * 2, 0.16, 0.12, r + i * 0.12, "triangle");
  });
}

/** Tono largo cuando llega la onda S. */
export function tonoFinal() {
  tono(520, 1.2, 0.35, 0, "sawtooth");
}

export function vibrar(patron: number | number[]) {
  try {
    navigator.vibrate?.(patron);
  } catch {
    /* sin vibración */
  }
}

/** Anuncio por voz, si el teléfono lo permite. */
export function hablar(texto: string) {
  try {
    const s = window.speechSynthesis;
    if (!s) return;
    s.cancel();
    const u = new SpeechSynthesisUtterance(texto);
    u.lang = "es-CO";
    u.rate = 1.1;
    s.speak(u);
  } catch {
    /* sin voz */
  }
}

let wakeLock: { release: () => Promise<void> } | null = null;
/** Mantiene la pantalla encendida mientras la página esté abierta (para no perder alertas). */
export async function mantenerPantalla(): Promise<boolean> {
  try {
    const nav = navigator as unknown as { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    if (!nav.wakeLock) return false;
    wakeLock = await nav.wakeLock.request("screen");
    return true;
  } catch {
    return false;
  }
}
export const pantallaRetenida = () => !!wakeLock;
