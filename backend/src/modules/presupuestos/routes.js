// Presupuestos por categoría, sus tareas contratadas y su aprobación.
// Las rutas aplican permisos, reciben req y devuelven res; la lógica de negocio está en service.js.

const router = require('express').Router();
const config = require('../../config');
const { autenticar, autorizar } = require('../../middlewares/auth');
const servicio = require('./service');
const ErrorHttp = require('../../utils/ErrorHttp');
const gestionar = autorizar(config.roles.ADMIN, config.roles.ADMINISTRACION);

router.use(autenticar, autorizar(config.roles.ADMIN, config.roles.SUPERVISOR, config.roles.ADMINISTRACION));

// GET /api/presupuestos/clientes: selector de clientes para la cotización.
router.get('/clientes', gestionar, async (req, res) => {
    res.json(await servicio.listarClientes(req.query));
});

// GET /api/presupuestos
router.get('/', async (req, res) => {
    res.json(await servicio.listar(req.user.rol === config.roles.SUPERVISOR ? { ...req.query, estado: 'Aprobado' } : req.query));
});

// GET /api/presupuestos/:id
router.get('/:id', async (req, res) => {
    const presupuesto = await servicio.obtener(req.params.id);
    if (req.user.rol === config.roles.SUPERVISOR && presupuesto.estado !== 'Aprobado') throw new ErrorHttp(403, 'Solo puedes consultar presupuestos aprobados');
    res.json(presupuesto);
});

// POST /api/presupuestos
router.post('/', gestionar, async (req, res) => {
    res.status(201).json(await servicio.guardar(req.body || {}, req.user.id_usuario));
});

// PUT /api/presupuestos/:id: reemplaza los datos editables mientras esté Pendiente.
router.put('/:id', gestionar, async (req, res) => {
    res.json(await servicio.guardar(req.body || {}, req.user.id_usuario, req.params.id));
});

// PATCH /api/presupuestos/:id/estado
router.patch('/:id/estado', gestionar, async (req, res) => {
    res.json(await servicio.cambiarEstado(req.params.id, req.body || {}, req.user.id_usuario));
});

module.exports = router;
