// Catálogo de categorías utilizadas en los presupuestos de servicios.
// Las rutas aplican permisos, reciben req y devuelven res; la lógica de negocio está en service.js.

const router = require('express').Router();
const config = require('../../config');
const { autenticar, autorizar } = require('../../middlewares/auth');
const servicio = require('./service');

// Administración consulta las categorías para presupuestar; su mantenimiento conserva los permisos propios.
router.use(autenticar, autorizar(config.roles.ADMIN, config.roles.SUPERVISOR, config.roles.ADMINISTRACION));

// GET /api/categorias-servicio
router.get('/', async (req, res) => {
    res.json(await servicio.listar(req.query));
});

// POST /api/categorias-servicio
router.post('/', autorizar(config.roles.ADMIN, config.roles.ADMINISTRACION), async (req, res) => {
    res.status(201).json(await servicio.guardar(req.body || {}, req.user.id_usuario));
});

// PUT /api/categorias-servicio/:id
router.put('/:id', autorizar(config.roles.ADMIN, config.roles.ADMINISTRACION), async (req, res) => {
    res.json(await servicio.guardar(req.body || {}, req.user.id_usuario, req.params.id));
});

module.exports = router;
