const CACHE_NAME = "my-cache-v9";
const urlsToCache = [];
// The server injects build assets only. Never cache navigations or account data,
// including HTML fetched through a client router rather than a navigation.
const staticUrls = new Set(urlsToCache.map((url) => new URL(url, self.location.href).href).filter((url) => {
    const pathname = new URL(url).pathname;
    return /\.(?:js|css|woff2?|ttf|otf|png|jpe?g|gif|svg|ico|webp)$/i.test(pathname)
        && !pathname.endsWith("/service-worker.js");
}));

const canCache = (response) => response && response.status === 200 && !response.redirected
    && !/\b(?:private|no-store)\b/i.test(response.headers.get("Cache-Control") || "")
    && /^(?:text\/css|(?:text|application)\/javascript|application\/x-javascript|image\/|font\/|application\/(?:font-|x-font-|vnd\.ms-fontobject))/i
        .test(response.headers.get("Content-Type") || "");

const admin = new URL("./", self.location.href);
const writer = [...staticUrls].find(url => {
    const file = new URL(url);
    return file.origin === admin.origin && file.pathname.startsWith(admin.pathname + "static/js/") &&
        /^offline-writer\.[a-f0-9]+\.js$/.test(file.pathname.split("/").pop());
});
const writerAvailable = async () => Boolean(writer && canCache(await (await caches.open(CACHE_NAME)).match(writer)));

self.addEventListener("message", event => {
    if (event.data !== "zrlog-offline-writer" || !event.ports[0]) return;
    event.waitUntil(writerAvailable().then(ready => event.ports[0].postMessage(ready)));
});

// Synthesize an account-free document only on transport failure. Never store the server's HTML.
async function writingPage(request) {
    try {
        return await fetch(request);
    } catch (error) {
        if (!await writerAvailable()) throw error;
        const script = new URL(writer).pathname;
        return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
            '<title>ZrLog</title><body><script src="' + script + '"></script></body>', {
            headers: {
                "Content-Type": "text/html; charset=utf-8",
                "Cache-Control": "no-store",
                "Referrer-Policy": "no-referrer",
                "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
            },
        });
    }
}

self.addEventListener("install", (event) => {
    self.skipWaiting();
    event.waitUntil(caches.open(CACHE_NAME).then((cache) => Promise.all([...staticUrls].map(async (url) => {
        try {
            const response = await fetch(url);
            if (canCache(response)) await cache.put(url, response);
        } catch {
            // An unavailable asset must not prevent activation and legacy cache cleanup.
        }
    }))));
});

self.addEventListener("activate", (event) => {
    event.waitUntil(caches.keys().then((names) => Promise.all(
        // Remove legacy caches containing authenticated pages before claiming tabs.
        names.filter((name) => /^my-cache-v\d+$/.test(name) && name !== CACHE_NAME)
            .map((name) => caches.delete(name))
    )).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
    const request = event.request;
    if (writer && request.method === "GET" && request.mode === "navigate" && request.destination === "document") {
        const url = new URL(request.url);
        if (url.origin === admin.origin && url.pathname.startsWith(admin.pathname) &&
            /^(?:(?:index|article-edit)(?:\.html)?)?$/.test(url.pathname.slice(admin.pathname.length))) {
            event.respondWith(writingPage(request));
            return;
        }
    }
    if (request.method !== "GET" || request.mode === "navigate" || request.destination === "document"
        || !staticUrls.has(request.url)) {
        return;
    }
    event.respondWith(caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached && canCache(cached)) return cached;
        const response = await fetch(request);
        if (canCache(response)) await cache.put(request, response.clone());
        return response;
    }));
});
