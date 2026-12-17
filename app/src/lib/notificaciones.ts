/**
 * Notificaciones push: avisan de una alerta (o de un simulacro de la charla) aunque la app esté cerrada.
 * El navegador pide permiso una vez; la suscripción se registra en la API (sin nombre ni ubicación).
 */
const VAPID: string = import.meta.env.VITE_VAPID_PUBLICA || "";
const API: string = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

export type EstadoNotif = "no-soportado" | "solo-instalada" | "bloqueadas" | "inactivas" | "activas";

const esIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const instalada = () => window.matchMedia?.("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

/** La app se publicó con las claves de notificaciones (si no, la opción ni se muestra). */
export const configuradas = () => !!VAPID && !!API;

export function soportadas(): boolean {
  return !!VAPID && !!API && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

/** Registra el service worker al abrir la app (no hace nada si el navegador no soporta push). */
export function registrarServicio() {
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => { navigator.serviceWorker.register("/sw.js").catch(() => { /* sin push */ }); });
}

export async function estadoNotificaciones(): Promise<EstadoNotif> {
  if (!soportadas()) return esIos() && !instalada() ? "solo-instalada" : "no-soportado";
  if (Notification.permission === "denied") return "bloqueadas";
  const reg = await navigator.serviceWorker.getRegistration();
  const sus = await reg?.pushManager.getSubscription();
  return sus && Notification.permission === "granted" ? "activas" : "inactivas";
}

/** Magnitud mínima de los avisos de sismos del catálogo del SGC (0 = ninguno). Se guarda en el teléfono. */
export function umbralSgc(): number {
  try { const v = Number(localStorage.getItem("sismoalerta.avisosSgc") ?? "3"); return [0, 3, 4, 5].includes(v) ? v : 3; } catch { return 3; }
}

/** Cambia el umbral y lo informa a la API (si las notificaciones están activas). */
export async function cambiarUmbralSgc(v: number) {
  try { localStorage.setItem("sismoalerta.avisosSgc", String(v)); } catch { /* modo privado */ }
  const reg = await navigator.serviceWorker?.getRegistration();
  const sus = await reg?.pushManager.getSubscription();
  if (sus) await enviarSuscripcion(sus);
}

function enviarSuscripcion(sus: PushSubscription) {
  return fetch(`${API}/suscripcion`, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...sus.toJSON(), sgc: umbralSgc() }) });
}

/**
 * Guarda en el teléfono (no se envía a ningún lado) el punto desde el que se mide la distancia en los avisos de sismos:
 * la ubicación aproximada de la persona o su ciudad.
 */
export async function guardarPuntoParaAvisos(p: { lat: number; lon: number; nombre: string } | null) {
  try {
    const c = await caches.open("sismoalerta-avisos");
    if (p) await c.put("/__punto", new Response(JSON.stringify(p), { headers: { "content-type": "application/json" } }));
    else await c.delete("/__punto");
  } catch { /* sin Cache Storage: el aviso sale sin distancia */ }
}

function claveBytes(b64: string) {
  const s = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

/** Pide permiso (debe llamarse desde un toque) y suscribe este teléfono. Devuelve el estado resultante. */
export async function activarNotificaciones(): Promise<EstadoNotif> {
  if (!soportadas()) return estadoNotificaciones();
  const permiso = await Notification.requestPermission();
  if (permiso !== "granted") return permiso === "denied" ? "bloqueadas" : "inactivas";
  const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
  await navigator.serviceWorker.ready;
  let sus = await reg.pushManager.getSubscription();
  sus ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: claveBytes(VAPID) });
  const r = await enviarSuscripcion(sus);
  if (!r.ok) throw new Error(`suscripción ${r.status}`);
  try { localStorage.setItem("sismoalerta.notif", "1"); } catch { /* modo privado */ }
  return "activas";
}

export async function desactivarNotificaciones(): Promise<EstadoNotif> {
  const reg = await navigator.serviceWorker?.getRegistration();
  const sus = await reg?.pushManager.getSubscription();
  if (sus) {
    await fetch(`${API}/suscripcion`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ baja: true, endpoint: sus.endpoint }) }).catch(() => {});
    await sus.unsubscribe().catch(() => {});
  }
  try { localStorage.setItem("sismoalerta.notif", "0"); } catch { /* modo privado */ }
  return estadoNotificaciones();
}

/** Si la persona ya las había activado, renueva la suscripción en la API (por si el navegador la cambió). */
export async function renovarSuscripcion() {
  try {
    if (!soportadas() || Notification.permission !== "granted" || localStorage.getItem("sismoalerta.notif") !== "1") return;
    const reg = await navigator.serviceWorker.ready;
    let sus = await reg.pushManager.getSubscription();
    sus ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: claveBytes(VAPID) });
    await enviarSuscripcion(sus);
  } catch { /* se reintenta en la próxima visita */ }
}
