const CACHE_NAME = "traveldrip-v293";
const APP_SHELL = [
  "/wallet-studio.js?v=7",
  "/wallet-studio.css?v=5",
  "/vendor/adventure-fredoka-600.ttf",
  "/trip-experiences.js?v=6",
  "/adventure-social.css?v=10",
  "/coastal-journal.css?v=8",
  "/icons/event-birthday.jpg",
  "/icons/event-wedding.jpg",
  "/icons/event-celebration.jpg",
  "/icons/coastal-lisbon-hero.jpg",
  "/icons/coastal-lisbon-tram.jpg",
  "/icons/coastal-sailing.jpg",
  "/icons/coastal-pastries.jpg",
  "/icons/coastal-friends.jpg",
  "/icons/coastal-camel.jpg",
  "/icons/coastal-flight.jpg",
  "/icons/coastal-stay.jpg",
  "/icons/coastal-cruise.jpg",
  "/icons/coastal-transport.jpg",

  "/adventure-social.js?v=7",
  "/vendor/adventure-nunito-400.ttf",
  "/vendor/adventure-nunito-700.ttf",
  "/vendor/adventure-nunito-900.ttf",
  "/icons/adventure-barcelona.jpg",
  "/icons/adventure-food-reference.jpg",
  "/icons/adventure-beach-reference.jpg",
  "/icons/adventure-culture-reference.jpg",
  "/icons/adventure-outdoors-reference.jpg",
  "/",
  "/index.html",
  "/login.html",
  "/register.html",
  "/privacy.html",
  "/terms.html",
  "/admin.html",
  "/offline.html",
  "/styles.css?v=126",
  "/navigation.css?v=93",
  "/app.js?v=136",
  "/personal-concierge.js?v=1",
  "/personal-concierge.css?v=1",
  "/ai-trip-proposal.js?v=5",
  "/ai-trip-proposal.css?v=1",
  "/passport-book.js?v=1",
  "/passport-book.css?v=2",
  "/auth-workflows.js?v=4",
  "/auth-workflows.css?v=2",
  "/planner-conversation.js?v=2",
  "/planner-conversation.css?v=2",
  "/photo-feed.js?v=9",
  "/photo-feed.css?v=3",
  "/trip-joy.js?v=8",
  "/trip-joy.css?v=1",
  "/event-studio.js?v=5",
  "/event-studio.css?v=3",
  "/trip-itinerary.js?v=6",
  "/trip-workspaces.js?v=10",
  "/journey-dashboard.js?v=14",
  "/travel-booking-search.js?v=1",
  "/travel-booking-search.css?v=1",
  "/discovery-studio.js?v=11",
  "/discovery-studio.css?v=5",
  "/journey-dashboard.css?v=5",
  "/vendor/lucide.min.js?v=1",
  "/trip-workspaces.css?v=5",
  "/planning-studio.js?v=1",
  "/planning-studio.css?v=2",
  "/icons/planning-coast.jpg",
  "/messaging-contacts.js?v=1",
  "/messaging.css?v=1",
  "/usability.js?v=4",
  "/trip-management.js?v=2",
  "/live-weather.js?v=1",
  "/simple.css?v=6",
  "/vendor/qrcode.js?v=1",
  "/public-config.js?v=3",
  "/manifest.webmanifest",
  "/robots.txt",
  "/icons/icon.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/traveldrip-logo-white.svg",
  "/icons/traveldrip-logo-stacked.svg"
];

const isSensitiveRequest = (request) => {
  const url = new URL(request.url);
  return request.method !== "GET"
    || url.pathname.startsWith("/api/")
    || url.pathname.includes("supabase")
    || request.headers.has("authorization");
};

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  if (url.origin !== self.location.origin || isSensitiveRequest(request)) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => response)
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          return (await cache.match("/index.html")) || cache.match("/offline.html");
        })
    );
    return;
  }

  // Code must revalidate before use. Query versions alone can retain stale
  // assets during a deployment or in an existing browser HTTP cache.
  if (request.destination === "script" || request.destination === "style" || /\.(?:js|css)$/.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request, { cache: "no-cache" });
        if (response.ok && response.type === "basic") await cache.put(request, response.clone());
        return response;
      } catch {
        return (await cache.match(request)) || Response.error();
      }
    })());
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request).then((response) => {
        if (response && response.ok && response.type === "basic") {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      }).catch(() => cached || caches.match("/offline.html"));
      return cached || networkFetch;
    })
  );
});

self.addEventListener("push", (event) => {
  const data = event.data ? event.data.json() : {};
  const title = data.title || "Travel-Drip";
  const options = {
    body: data.body || "You have a trip update.",
    icon: "/icons/icon.svg",
    badge: "/icons/icon-192.png",
    data: { url: data.url || "/" }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/";
  event.waitUntil(clients.openWindow(url));
});
