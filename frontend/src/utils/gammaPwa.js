/*
 * Preparación de Gamma como aplicación instalable y con acceso sin conexión.
 * En producción enlaza el manifiesto y registra el servicio de caché; esto no sincroniza por sí solo los formularios con el backend.
 */

let solicitudInstalacion = null;
const oyentes = new Set();
export const obtenerInstalacionGamma = () => solicitudInstalacion;
export function escucharInstalacionGamma(oyente) {
    oyentes.add(oyente);
    return () => oyentes.delete(oyente);
}
function actualizarSolicitud(solicitud) {
    solicitudInstalacion = solicitud;
    oyentes.forEach(oyente => oyente());
}
export function descartarInstalacionGamma() { actualizarSolicitud(null); }

export function prepararPwaGamma() {
    // Reutiliza la identidad preparada en el HTML al entrar directamente a Gamma.
    const iconoSitio = document.getElementById('icono-sitio');
    const iconoErp = iconoSitio?.dataset.erp || iconoSitio?.getAttribute('href');
    if (iconoSitio) iconoSitio.href = '/gamma-icon-192-v2.png';
    // Conserva la invitación aunque llegue antes de iniciar sesión en terreno.
    const ofrecer = evento => {
        if (window.matchMedia('(display-mode: standalone)').matches) return;
        evento.preventDefault();
        actualizarSolicitud(evento);
    };
    const instalada = () => actualizarSolicitud(null);
    window.addEventListener('beforeinstallprompt', ofrecer);
    window.addEventListener('appinstalled', instalada);
    const enlace = document.getElementById('gamma-manifest') || document.createElement('link');
    enlace.id = 'gamma-manifest';
    enlace.rel = 'manifest';
    enlace.href = '/gamma.webmanifest';
    document.head.append(enlace);
    const iconoApple = document.getElementById('gamma-apple-icon') || document.createElement('link');
    iconoApple.id = 'gamma-apple-icon';
    iconoApple.rel = 'apple-touch-icon';
    iconoApple.href = '/gamma-icon-180-v2.png';
    document.head.append(iconoApple);
    const colorTema = document.getElementById('gamma-theme') || document.createElement('meta');
    colorTema.id = 'gamma-theme';
    colorTema.name = 'theme-color';
    colorTema.content = '#34376e';
    document.head.append(colorTema);
    if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/gamma-sw.js', { scope: '/' }).catch(error => {
        console.warn('No se pudo preparar el acceso sin conexión de terreno:', error.message);
    });
    return () => {
        enlace.remove();
        iconoApple.remove();
        colorTema.remove();
        if (iconoSitio && iconoErp) {
            iconoSitio.setAttribute('href', iconoErp);
            delete iconoSitio.dataset.erp;
        }
        window.removeEventListener('beforeinstallprompt', ofrecer);
        window.removeEventListener('appinstalled', instalada);
        actualizarSolicitud(null);
    };
}
