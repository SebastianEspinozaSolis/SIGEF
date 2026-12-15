// Consulta de materiales entregados a técnicos y sus firmas de recepción.
// Las rutas aplican permisos, reciben req y devuelven res; la lógica de negocio está en service.js.

const router = require('express').Router();
const { roles } = require('../../config');
const { autenticar, autorizar } = require('../../middlewares/auth');
const servicio = require('./service');

// Consulta de entregas y confirmaciones: nunca registra ni modifica movimientos.
router.use(autenticar, autorizar(roles.ADMIN, roles.BODEGA));
// GET /api/entregas-tecnicos
router.get('/', async (req, res) => res.json(await servicio.listar(req.query)));
// GET /api/entregas-tecnicos/:id/firma
router.get('/:id/firma', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await servicio.obtenerFirma(req.params.id));
});
// GET /api/entregas-tecnicos/:id
router.get('/:id', async (req, res) => res.json(await servicio.obtener(req.params.id)));
module.exports = router;
