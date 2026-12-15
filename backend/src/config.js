// Configuración del sistema: puerto, conexiones, orígenes permitidos y roles.
require('dotenv').config(); // Carga las variables del archivo .env.

// En producción se exige el origen real del frontend; en desarrollo se admite Vite local.
const origenesConfigurados = process.env.CORS_ORIGINS ?? (process.env.NODE_ENV === 'production'
    ? '' : 'http://localhost:5173,http://127.0.0.1:5173');
// Separa y valida los orígenes; Set elimina los duplicados una vez normalizados.
const corsOrigins = [...new Set(origenesConfigurados.split(',').map(origen => {
    try {
        const url = new URL(origen.trim());
        if (
            !['http:', 'https:'].includes(url.protocol) // Solo HTTP o HTTPS.
            || url.hostname.includes('*') // Sin comodines en el dominio.
            || url.username || url.password // Sin credenciales en la URL.
            || url.pathname !== '/' // Sin rutas de páginas.
            || url.search || url.hash // Sin parámetros ni fragmentos.
        ) throw new Error();
        return url.origin;
    } catch {
        throw new Error('Configura CORS_ORIGINS con los orígenes HTTP/HTTPS del frontend separados por comas, sin rutas ni comodines.');
    }
}))];

module.exports = {
    port: process.env.PORT || 3000,
    databaseUrl: process.env.DATABASE_URL,
    jwtSecret: process.env.JWT_SECRET,
    corsOrigins,
    // Nombres de los roles, tal cual están en la tabla rol
    roles: {
        ADMIN: 'Administrador General',
        ADMINISTRACION: 'Administración',
        BODEGA: 'Bodega/Logística',
        SUPERVISOR: 'Supervisor de Obras',
        TECNICO: 'Técnico',
    },
};
