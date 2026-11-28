const CACHE = "pit-wall-shell-v1";
const BASE = new URL("./", self.location.href);
const SHELL = new URL("index.html", BASE).href;
const FILES = [
  "index.html", "pit-wall.webmanifest",
  "assets/pit-wall-icon-180.png", "assets/pit-wall-icon-192.png", "assets/pit-wall-icon-512.png",
  "games/pit-wall.js", "games/pit-wall-balance.js", "games/pit-wall-balance-panel.js",
  "games/pit-wall-weather.js", "games/practice-session.js", "games/practice-classification.js",
  "games/sprint-race.js", "games/route-debug.js", "games/route-marker.js", "games/life-sim.js",
  ...["abudhabi", "australia", "austria", "azerbaijan", "bahrain", "belgium", "brazil",
    "canada", "china", "greatbritain", "hungary", "italy", "japan", "lasvegas", "madrid",
    "mexico", "miami", "monaco", "portugal", "qatar", "saudi", "singapore", "turkey", "usa"]
    .map((name) => `games/${name}-route.json`),
  ...["Abu_Dhabi", "Australia", "Austria", "Azerbaijan", "Bahrain", "Belgian", "Brazil",
    "Canada", "China", "Great_Britain", "Hungary", "Italy", "Japan", "Las_Vegas", "Madrid",
    "Mexico", "Miami", "Monaco", "Portuguese", "Qatar", "Saudi_Arabia", "Singapore", "Turkey", "USA"]
    .map((name) => `assets/${name}_Circuit_Trimmed.png`),
].map((path) => new URL(path, BASE).href);
const FILE_SET = new Set(FILES);

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys
    .filter((key) => key.startsWith("pit-wall-shell-") && key !== CACHE)
    .map((key) => caches.delete(key)))));
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  const appNavigation = event.request.mode === "navigate"
    && (url.href.split("?")[0] === SHELL || url.href.split("?")[0] === BASE.href)
    && url.searchParams.get("app") === "pit-wall";
  if (!appNavigation && !FILE_SET.has(url.href)) return;

  event.respondWith((async () => {
    if (!appNavigation) {
      const client = await self.clients.get(event.clientId);
      if (!client || new URL(client.url).searchParams.get("app") !== "pit-wall") {
        return fetch(event.request);
      }
    }
    const cache = await caches.open(CACHE);
    let response;
    try {
      response = await fetch(event.request);
    } catch (error) {
      const cached = await cache.match(appNavigation ? SHELL : event.request);
      if (cached) return cached;
      throw error;
    }
    if (response.ok) {
      try {
        await cache.put(appNavigation ? SHELL : event.request, response.clone());
      } catch (error) {
        console.error("Could not update the Pit Wall offline cache.", error);
      }
    }
    return response;
  })());
});
