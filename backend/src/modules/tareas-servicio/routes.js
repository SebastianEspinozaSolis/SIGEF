// Tareas del catálogo, precios sugeridos y comprobaciones de checklist.
// Las rutas aplican permisos, reciben req y devuelven res; la lógica de negocio está en service.js.

const router = require('express').Router();
const config = require('../../config');
const { autenticar, autorizar } = require('../../middlewares/auth');
const servicio = require('./service');
const ErrorHttp = require('../../utils/ErrorHttp');
// Administración mantiene datos comerciales; el checklist corresponde a supervisión.
function comprobarItems(req, res, next) {
    if (req.user.rol === config.roles.ADMINISTRACION && req.body?.items !== undefined) throw new ErrorHttp(403, 'El checklist se gestiona desde supervisión');
    next();
}

// Administración necesita consultar tareas y crear una nueva desde el presupuesto.
router.use(autenticar, autorizar(config.roles.ADMIN, config.roles.SUPERVISOR, config.roles.ADMINISTRACION));

// GET /api/tareas-servicio
router.get('/', async (req, res) => {
    res.json(await servicio.listar(req.query));
});

// GET /api/tareas-servicio/:id
router.get('/:id', async (req, res) => {
    res.json(await servicio.obtener(req.params.id));
});

// POST /api/tareas-servicio
router.post('/', autorizar(config.roles.ADMIN, config.roles.ADMINISTRACION), comprobarItems, async (req, res) => {
    res.status(201).json(await servicio.guardar(req.body || {}, req.user.id_usuario));
});

// PUT /api/tareas-servicio/:id
router.put('/:id', autorizar(config.roles.ADMIN, config.roles.ADMINISTRACION), comprobarItems, async (req, res) => {
    res.json(await servicio.guardar(req.body || {}, req.user.id_usuario, req.params.id));
});

// PUT /api/tareas-servicio/:id/checklist
router.put('/:id/checklist', autorizar(config.roles.ADMIN, config.roles.SUPERVISOR), async (req, res) => {
    res.json(await servicio.guardar(req.body || {}, req.user.id_usuario, req.params.id, true));
});

module.exports = router;
