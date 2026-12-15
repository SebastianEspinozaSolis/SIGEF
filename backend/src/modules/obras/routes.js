// Obras, técnicos asignados, avances y validaciones del cierre definitivo.
// Las rutas aplican permisos, reciben req y devuelven res; la lógica de negocio está en service.js.

const router = require('express').Router();
const config = require('../../config');
const { autenticar, autorizar } = require('../../middlewares/auth');
const servicio = require('./service');

router.use(autenticar, autorizar(config.roles.ADMIN, config.roles.SUPERVISOR, config.roles.ADMINISTRACION));

// GET /api/obras/tecnicos: técnicos activos y cantidad de obras por estado.
router.get('/tecnicos', autorizar(config.roles.ADMIN, config.roles.SUPERVISOR), async (req, res) => {
    res.json(await servicio.listarTecnicos(req.query));
});

// GET /api/obras
router.get('/', autorizar(config.roles.ADMIN, config.roles.SUPERVISOR), async (req, res) => {
    res.json(await servicio.listar(req.query));
});

// GET /api/obras/:id/firma: conformidad de una obra finalizada, solo lectura.
router.get('/:id/firma', autorizar(config.roles.ADMIN, config.roles.SUPERVISOR), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await servicio.obtenerFirma(req.params.id));
});

// GET /api/obras/:id: ficha con egresos netos de reversas.
router.get('/:id', autorizar(config.roles.ADMIN, config.roles.SUPERVISOR, config.roles.ADMINISTRACION), async (req, res) => {
    res.json(await servicio.obtener(req.params.id));
});

// Administracion puede consultar la ficha, pero no gestionar la obra.
router.use(autorizar(config.roles.ADMIN, config.roles.SUPERVISOR));

// POST /api/obras
router.post('/', async (req, res) => {
    res.status(201).json(await servicio.guardar(req.body || {}, req.user.id_usuario));
});

// PUT /api/obras/:id
router.put('/:id', async (req, res) => {
    res.json(await servicio.guardar(req.body || {}, req.user.id_usuario, req.params.id));
});

// PATCH /api/obras/:id/estado
router.patch('/:id/estado', async (req, res) => {
    res.json(await servicio.cambiarEstado(req.params.id, req.body || {}, req.user.id_usuario));
});

module.exports = router;
