// Service worker de SismoAlerta: solo recibe las notificaciones push (no guarda la página en caché).
// Avisa aunque la app esté cerrada: el teléfono muestra la notificación con vibración y su sonido de notificaciones.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch { m = {}; }
  const titulo = m.titulo || "SismoAlerta";
  e.waitUntil((async () => {
    // si la app está abierta y a la vista, ella ya muestra la alerta con su sirena: la notificación sale en silencio
    const ventanas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const aLaVista = ventanas.some((c) => c.visibilityState === "visible");
    await self.registration.showNotification(titulo, {
      body: m.cuerpo || "",
      tag: m.tag || "sismoalerta",
      renotify: true,
      requireInteraction: !!m.urgente,
      silent: aLaVista,
      vibrate: m.urgente ? [700, 200, 700, 200, 700, 200, 1200] : [200],
      icon: "/marca-192.png",
      badge: "/marca-192.png",
      lang: "es-CO",
      timestamp: Date.now(),
      data: { url: m.url || "/" },
    });
  })());
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/", self.location.origin).href;
  e.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const abierta = ventanas.find((c) => c.url.startsWith(self.location.origin));
    if (abierta) { await abierta.focus(); if ("navigate" in abierta) await abierta.navigate(url).catch(() => {}); return; }
    await self.clients.openWindow(url);
  })());
});
