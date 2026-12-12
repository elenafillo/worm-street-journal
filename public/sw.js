// The service worker. Push only: it caches nothing and has no fetch handler,
// so a deploy can never leave a phone running an old bundle.
//
// A push carries JSON: { title, body, url, tag, image }. Every push must show
// a notification. Safari revokes the subscription after a few that don't.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { /* plain text, or nothing */ }

  event.waitUntil(self.registration.showNotification(data.title || "Worm Street Journal", {
    body: data.body || "",
    icon: "/icons/icon-192.png",
    // Same tag replaces rather than stacks: one notification per story.
    tag: data.tag,
    // ...but still buzz when it does: a new comment on a busy story.
    renotify: !!data.tag,
    // Android shows the photo; iOS ignores it.
    image: data.image,
    data: { url: data.url || "/" },
  }));
});

// Tapping a notification: bring an open tab to the story, or open one.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;

  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const tab of tabs) {
      if (new URL(tab.url).origin === self.location.origin) {
        await tab.focus();
        return tab.navigate(url);
      }
    }
    return self.clients.openWindow(url);
  })());
});

// The push service rotated the subscription. Swap it in, keeping the channels.
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil((async () => {
    const options = event.oldSubscription?.options;
    if (!options) return;
    const fresh = event.newSubscription || await self.registration.pushManager.subscribe(options);
    await fetch("/api/push", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "replace",
        old_endpoint: event.oldSubscription.endpoint,
        subscription: fresh.toJSON(),
      }),
    });
  })());
});
