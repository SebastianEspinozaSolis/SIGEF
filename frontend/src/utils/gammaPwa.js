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
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    // Conserva la invitación aunque llegue antes de iniciar sesión en terreno.
    const ofrecer = evento => {
        if (window.matchMedia('(display-mode: standalone)').matches) return;
        evento.preventDefault();
        actualizarSolicitud(evento);
    };
    const instalada = () => actualizarSolicitud(null);
    window.addEventListener('beforeinstallprompt', ofrecer);
    window.addEventListener('appinstalled', instalada);
    const enlace = document.createElement('link');
    enlace.rel = 'manifest';
    enlace.href = '/gamma.webmanifest';
    document.head.append(enlace);
    const iconoApple = document.createElement('link');
    iconoApple.rel = 'apple-touch-icon';
    iconoApple.href = '/gamma-icon-180-v2.png';
    document.head.append(iconoApple);
    const colorTema = document.createElement('meta');
    colorTema.name = 'theme-color';
    colorTema.content = '#34376e';
    document.head.append(colorTema);
    navigator.serviceWorker.register('/gamma-sw.js', { scope: '/' }).catch(error => {
        console.warn('No se pudo preparar el acceso sin conexión de terreno:', error.message);
    });
    return () => {
        enlace.remove();
        iconoApple.remove();
        colorTema.remove();
        window.removeEventListener('beforeinstallprompt', ofrecer);
        window.removeEventListener('appinstalled', instalada);
        actualizarSolicitud(null);
    };
}
