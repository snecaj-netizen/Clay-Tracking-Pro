/* Clay Performance Push & Notification Service Worker Module */
self.addEventListener('push', function(event) {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json();
    } catch (e) {
      data = { title: 'Clay Performance', body: event.data.text() };
    }
  }

  const title = data.title || 'Clay Performance';
  const targetUrl = data.url || '/notifications';
  const tag = data.tag || ('clay-notif-' + (data.id || Date.now()));
  const options = {
    body: data.body || 'Hai una nuova notifica su Clay Performance',
    icon: data.icon || '/icon-192.png',
    badge: data.badge || '/icon-192.png',
    tag: tag,
    renotify: true,
    vibrate: [150, 75, 150],
    timestamp: data.timestamp || Date.now(),
    data: {
      url: targetUrl,
      notificationId: data.id || null,
    },
  };

  event.waitUntil((async function() {
    const tasks = [
      self.registration.showNotification(title, options),
    ];

    if (typeof navigator !== 'undefined' && 'setAppBadge' in navigator) {
      const badgeCount = typeof data.unreadCount === 'number' && data.unreadCount > 0 ? data.unreadCount : undefined;
      tasks.push(
        (badgeCount ? navigator.setAppBadge(badgeCount) : navigator.setAppBadge()).catch(function() {})
      );
    }

    try {
      const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of windowClients) {
        client.postMessage({
          type: 'CLAY_PUSH_RECEIVED',
          notification: {
            title,
            body: options.body,
            url: targetUrl,
            unreadCount: data.unreadCount,
          },
        });
      }
    } catch (_) {
      // Ignore client broadcast issues
    }

    await Promise.all(tasks);
  })());
});

self.addEventListener('notificationclick', function(event) {
  event.notification.close();

  const rawUrl = (event.notification && event.notification.data && event.notification.data.url) || '/notifications';
  const urlToOpen = new URL(rawUrl, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true,
    }).then(function(windowClients) {
      let matchingClient = null;
      for (let i = 0; i < windowClients.length; i++) {
        const windowClient = windowClients[i];
        try {
          if (new URL(windowClient.url).origin === self.location.origin) {
            matchingClient = windowClient;
            break;
          }
        } catch (_) {}
      }

      if (matchingClient) {
        try {
          matchingClient.postMessage({ type: 'CLAY_NAVIGATE', url: rawUrl });
        } catch (_) {}

        if (typeof matchingClient.focus === 'function') {
          return matchingClient.focus().catch(function() {
            return self.clients.openWindow(urlToOpen);
          });
        }
      }

      return self.clients.openWindow(urlToOpen);
    })
  );
});

self.addEventListener('pushsubscriptionchange', function(event) {
  event.waitUntil((async function() {
    try {
      const options = event.oldSubscription && event.oldSubscription.options
        ? event.oldSubscription.options
        : { userVisibleOnly: true };
      const newSubscription = await self.registration.pushManager.subscribe(options);
      const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of windowClients) {
        client.postMessage({
          type: 'CLAY_PUSH_SUBSCRIPTION_CHANGED',
          subscription: newSubscription ? newSubscription.toJSON() : null,
        });
      }
    } catch (_) {
      // Will re-sync next time user opens the app
    }
  })());
});

self.addEventListener('message', function(event) {
  if (event && event.data && event.data.type === 'SKIP_WAITING' && typeof self.skipWaiting === 'function') {
    self.skipWaiting();
  }
});
