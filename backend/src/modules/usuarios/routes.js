// Gestión de cuentas, estados y anonimización con trazabilidad.
// Las rutas aplican permisos, reciben req y devuelven res; la lógica de negocio está en service.js.

const router = require('express').Router();
const config = require('../../config');
const { autenticar, autorizar } = require('../../middlewares/auth');
const servicio = require('./service');

// Todas las rutas de gestion de usuarios son solo para Administrador General
router.use(autenticar, autorizar(config.roles.ADMIN));

// GET /api/usuarios
router.get('/', async (req, res) => {
    const usuarios = await servicio.listarUsuarios(req.query);
    res.json(usuarios);
});

// POST /api/usuarios
router.post('/', async (req, res) => {
    const usuario = await servicio.crearUsuario(req.body || {}, req.user.id_usuario);
    res.status(201).json(usuario);
});

// PATCH /api/usuarios/:id/estado
router.patch('/:id/estado', async (req, res) => {
    const usuario = await servicio.cambiarEstado(
        req.params.id, req.body?.estado, req.user.id_usuario
    );
    res.json(usuario);
});

// La confirmacion se exige aparte del cambio reversible Activo/Inactivo.
router.post('/:id/anonimizar', async (req, res) => {
    res.json(await servicio.anonimizarUsuario(req.params.id, req.body?.confirmacion, req.user.id_usuario));
});

module.exports = router;
