// Autenticación, consulta de la sesión y cambio de contraseña personal.
// Las rutas aplican permisos, reciben req y devuelven res; la lógica de negocio está en service.js.

// Rutas HTTP: reciben la peticion, aplican seguridad y envian la respuesta
const router = require('express').Router();
const { autenticar } = require('../../middlewares/auth');
const { limitarLogin, reiniciarIntentosLogin } = require('../../middlewares/limitarLogin');
const servicio = require('./service');

// POST /api/auth/login
router.post('/login', limitarLogin, async (req, res) => {
    const resultado = await servicio.login(req.body || {});
    await reiniciarIntentosLogin(req);
    res.json(resultado);
});

// GET /api/auth/me: requiere una cuenta activa y un token valido
router.get('/me', autenticar, async (req, res) => {
    const usuario = await servicio.obtenerUsuario(req.user.id_usuario);
    res.json(usuario);
});

// PATCH /api/auth/password: el id sale del token, no del formulario
router.patch('/password', autenticar, async (req, res) => {
    const resultado = await servicio.cambiarPassword(req.user.id_usuario, req.body || {});
    res.json(resultado);
});

module.exports = router;
