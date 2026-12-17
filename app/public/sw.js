// Service worker de SismoAlerta: solo recibe las notificaciones push (no guarda la página en caché).
// Avisa aunque la app esté cerrada: el teléfono muestra la notificación con vibración y su sonido de notificaciones.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch { m = {}; }
  const titulo = m.titulo || "SismoAlerta";
  e.waitUntil((async () => {
    // sismo del catálogo del SGC: la distancia a la persona se calcula aquí, con el punto guardado en este teléfono
    let cuerpo = m.cuerpo || "";
    if (m.tipo === "catalogo" && typeof m.lat === "number") {
      const p = await puntoGuardado();
      if (p) cuerpo = `A ${Math.round(distanciaKm(p.lat, p.lon, m.lat, m.lon))} km de ${p.nombre} · ${cuerpo}`;
    }
    // si la app está abierta y a la vista, ella ya muestra la alerta con su sirena: la notificación sale en silencio
    const ventanas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const aLaVista = ventanas.some((c) => c.visibilityState === "visible");
    await self.registration.showNotification(titulo, {
      body: cuerpo,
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

async function puntoGuardado() {
  try {
    const r = await (await caches.open("sismoalerta-avisos")).match("/__punto");
    return r ? await r.json() : null;
  } catch { return null; }
}

function distanciaKm(a, b, c, d) {
  const r = Math.PI / 180, x = Math.sin(((c - a) * r) / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(((d - b) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(x));
}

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
