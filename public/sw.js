/* Service Worker for Bộp! - Cốc Cốc
 * Supports standard Web Push AND Declarative Web Push JSON shape (Safari 18.4+).
 */

self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {
      title: "Bộp!",
      body: event.data ? event.data.text() : "Có ai đó vừa cốc cốc bạn kìa!",
    };
  }

  // Support both Declarative Web Push shape ({ notification: { title, body, navigate } })
  // and standard payload shape ({ title, body, url, knockId, roomCode })
  const notif = payload.notification || payload;
  const title = notif.title || "Bộp!";
  const body = notif.body || "Có một tiếng cốc cốc mới từ bạn thân!";
  const roomCode = payload.data?.roomCode || payload.roomCode || "";
  const knockId = payload.data?.knockId || payload.knockId || "";
  const messageId = payload.data?.messageId || payload.messageId || "";
  const query = knockId
    ? `?replay=${encodeURIComponent(knockId)}`
    : messageId
      ? `?msg=${encodeURIComponent(messageId)}`
      : "";
  const fallbackUrl = roomCode ? `/r/${roomCode}${query}` : "/";
  const url = notif.navigate || payload.url || fallbackUrl;

  const options = {
    body,
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    tag: roomCode ? `bop-${roomCode}` : "bop-knock",
    renotify: true,
    vibrate: [90, 45, 90],
    data: {
      url,
      roomCode,
      knockId,
      messageId,
    },
  };

  const tasks = [self.registration.showNotification(title, options)];
  if (self.navigator && typeof self.navigator.setAppBadge === "function") {
    tasks.push(self.navigator.setAppBadge(1).catch(() => { }));
  }

  event.waitUntil(Promise.all(tasks));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const data = event.notification.data || {};
  const targetUrl = data.url || "/";

  const tasks = [];
  if (self.navigator && typeof self.navigator.clearAppBadge === "function") {
    tasks.push(self.navigator.clearAppBadge().catch(() => { }));
  }

  tasks.push(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          const clientUrl = new URL(client.url);
          const matchRoom =
            data.roomCode && clientUrl.pathname.startsWith(`/r/${data.roomCode}`);
          if (matchRoom || clientUrl.pathname === targetUrl.split("?")[0]) {
            if (data.knockId) {
              client.postMessage({
                type: "REPLAY_KNOCK",
                knockId: data.knockId,
                roomCode: data.roomCode,
              });
            }
            if (data.messageId) {
              client.postMessage({
                type: "SHOW_MESSAGE",
                messageId: data.messageId,
                roomCode: data.roomCode,
              });
            }
            if ("focus" in client) {
              return client.focus();
            }
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      }),
  );

  event.waitUntil(Promise.all(tasks));
});
