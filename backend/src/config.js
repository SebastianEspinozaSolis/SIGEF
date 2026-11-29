//Configuraciones del sistema
//Puertos, url, nombres de roles
require('dotenv').config(); // carga env

// En producción se exige el origen real del frontend; en desarrollo se admite Vite local.
const origenes = process.env.CORS_ORIGINS ?? (process.env.NODE_ENV === 'production'
    ? '' : 'http://localhost:5173,http://127.0.0.1:5173');
const corsOrigins = [...new Set(origenes.split(',').map(origen => {
    try {
        const url = new URL(origen.trim());
        if (!['http:', 'https:'].includes(url.protocol) || url.hostname.includes('*') || url.username || url.password
            || url.pathname !== '/' || url.search || url.hash) throw new Error();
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
