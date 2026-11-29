// Limita los fallos de una combinación de IP y correo; los contadores viven en RAM.
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { createHash } = require('node:crypto');

// Cambia aquí el plazo y los fallos permitidos antes de rechazar nuevos intentos.
const VENTANA_MINUTOS = 5;
const MAX_INTENTOS_FALLIDOS = 5;

const limitarLogin = rateLimit({
    windowMs: VENTANA_MINUTOS * 60 * 1000,
    limit: MAX_INTENTOS_FALLIDOS,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator(req) {
        const correo = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
        // Agrupa IPv6 correctamente y evita conservar correos como claves del contador.
        return createHash('sha256').update(JSON.stringify([ipKeyGenerator(req.ip), correo])).digest('hex');
    },
    skipSuccessfulRequests: true,
    // Cuenta credenciales rechazadas o mal formadas; un error interno no penaliza al usuario.
    requestWasSuccessful: (_req, res) => ![400, 401].includes(res.statusCode),
    handler(req, res) {
        const segundos = Math.max(1, Math.ceil((req.rateLimit.resetTime.getTime() - Date.now()) / 1000));
        res.set('Cache-Control', 'no-store');
        res.status(429).json({
            mensaje: `Demasiados intentos de inicio de sesión. Intenta nuevamente en ${segundos} segundos.`,
            reintentar_en_segundos: segundos,
        });
    },
});

// Un acceso correcto borra también los fallos anteriores, no solo el intento actual.
async function reiniciarIntentosLogin(req) {
    await limitarLogin.resetKey(req.rateLimit.key);
}

module.exports = { limitarLogin, reiniciarIntentosLogin };
