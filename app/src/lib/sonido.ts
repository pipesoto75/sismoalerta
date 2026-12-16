// Sonidos sintetizados con Web Audio (sin archivos): sirena de alerta, pitido por segundo y tono final.
// Los navegadores solo permiten sonar después de un toque del usuario: `activar()` se llama desde un botón.

let ctx: AudioContext | null = null;
let maestro: GainNode | null = null;

export function audioActivo() {
  return !!ctx && ctx.state === "running";
}

export async function activarAudio(): Promise<boolean> {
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
    tono(880, 0.08, 0.15);                 // confirmación corta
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
