// Durante la compilación, genera gamma-sw.js con los recursos necesarios para abrir Gamma sin conexión.
// Incluye la entrada compartida y las dependencias de terreno, sin precargar las demás pantallas del ERP.
export default function gammaPwa() {
    return {
        name: 'gamma-pwa',
        generateBundle(_opciones, bundle) {
            // bundle es el conjunto de archivos que produce Vite; chunk es un bloque de JavaScript generado.
            const archivos = new Set(['/terreno/', '/gamma/', '/gamma-icon-192-v2.png', '/gamma-icon-512-v2.png', '/gamma-icon-180-v2.png', '/gamma.webmanifest']);
            // Recorre las dependencias y evita incluir dos veces el mismo recurso.
            const visitar = archivo => {
                if (!archivo || archivos.has(`/${archivo}`)) return;
                archivos.add(`/${archivo}`);
                const chunk = bundle[archivo];
                if (chunk?.type !== 'chunk') return;
                chunk.imports.forEach(visitar);
                chunk.viteMetadata?.importedCss?.forEach(visitar);
                chunk.viteMetadata?.importedAssets?.forEach(visitar);
            };
            for (const chunk of Object.values(bundle)) {
                if (chunk.type === 'chunk' && (chunk.isEntry || chunk.facadeModuleId?.replaceAll('\\', '/').endsWith('/pages/gamma/PortalGamma.jsx'))) visitar(chunk.fileName);
            }
            const recursos = JSON.stringify([...archivos]);
            // Identifica la caché según la lista de recursos generados; no es una huella de seguridad.
            const listaRecursos = [...archivos].join('|');
            let codigoVersion = 0;
            for (const caracter of listaRecursos) codigoVersion = (Math.imul(31, codigoVersion) + caracter.charCodeAt(0)) | 0;
            // El código siguiente se ejecuta en el navegador como service worker, fuera de React.
            this.emitFile({ type: 'asset', fileName: 'gamma-sw.js', source: `
const CACHE = 'sigef-gamma-${codigoVersion >>> 0}';
const RECURSOS = ${recursos};
// Al instalarse, guarda los recursos; al activarse, elimina las cachés anteriores de Gamma.
self.addEventListener('install', evento => evento.waitUntil(caches.open(CACHE).then(cache => cache.addAll(RECURSOS))));
self.addEventListener('activate', evento => evento.waitUntil((async () => {
  for (const clave of await caches.keys()) if (clave.startsWith('sigef-gamma-') && clave !== CACHE) await caches.delete(clave);
  await self.clients.claim();
})()));
self.addEventListener('fetch', evento => {
  const url = new URL(evento.request.url);
  if (evento.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  // Las consultas a la API quedan fuera de esta caché; los datos de trabajo se gestionan por separado.
  const terreno = ['/terreno', '/gamma'].some(base => url.pathname === base || url.pathname.startsWith(base + '/'));
  // Al navegar, intenta usar la red y abre la copia guardada de terreno si falla la conexión.
  if (evento.request.mode === 'navigate' && terreno) {
    evento.respondWith(fetch(evento.request).catch(() => caches.open(CACHE).then(cache => cache.match('/terreno/'))));
  } else if (RECURSOS.includes(url.pathname)) {
    evento.respondWith(caches.open(CACHE).then(async cache => (await cache.match(evento.request)) || fetch(evento.request)));
  }
});` });
        },
    };
}
