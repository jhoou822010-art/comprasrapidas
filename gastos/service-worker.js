// Service worker do Meu Controle de Gastos.
// - Guarda os arquivos do app para funcionar offline.
// - NUNCA mexe no IndexedDB: atualizar o app não apaga lançamentos.
// - Só apaga caches antigos DESTE app (prefixo "mcg-"), sem tocar nos de outros apps do mesmo domínio.
// Ao publicar uma nova versão, aumente VERSAO para que o celular baixe os arquivos novos.
const VERSAO = 'v1.0.0';
const CACHE = 'mcg-' + VERSAO;
const BASE = new URL('./', self.location.href).href; // funciona em subdiretório (ex.: /gastos/)
const ARQUIVOS = [
  '', 'index.html', 'manifest.json', 'css/app.css',
  'js/app.js', 'js/db.js', 'js/fmt.js', 'js/regras.js', 'js/parser.js', 'js/voz.js', 'js/xlsx.js', 'js/exportar.js', 'js/servicos.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
].map(a => BASE + a);

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS.map(u => new Request(u, { cache: 'reload' })))));
  // a nova versão espera o usuário tocar em "Atualizar" (ou fechar o app) para assumir
});

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('mcg-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('message', e => { if (e.data === 'atualizar') self.skipWaiting(); });

// Cache primeiro (rápido e offline); páginas sem cache caem no index.html guardado.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(BASE)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const chave = url.origin + url.pathname; // ignora ?query e #hash
    const salvo = await cache.match(chave) || (req.mode === 'navigate' ? await cache.match(BASE + 'index.html') : null);
    if (salvo) return salvo;
    try { return await fetch(req); } catch (_) { return (req.mode === 'navigate' && await cache.match(BASE)) || Response.error(); }
  })());
});
