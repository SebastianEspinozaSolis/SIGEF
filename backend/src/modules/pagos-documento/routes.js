// Deudas y abonos de documentos de proveedores y clientes.
// Las rutas aplican permisos, reciben req y devuelven res; la lógica de negocio está en service.js.

const router = require('express').Router();
const config = require('../../config');
const { autenticar, autorizar } = require('../../middlewares/auth');
const servicio = require('./service');
const exportaciones = require('../exportaciones/service');

router.use(autenticar, autorizar(config.roles.ADMIN, config.roles.ADMINISTRACION));

// GET /api/pagos-documento/por-pagar/excel
router.get('/por-pagar/excel', async (req, res) => {
    const datos = await servicio.listarPorPagar(req.query, true);
    res.set('Cache-Control', 'no-store');
    res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.attachment('facturas-por-pagar.xlsx');
    res.send(exportaciones.crearExcelDeudas(datos, req.query));
});

// GET /api/pagos-documento/por-pagar: facturas de proveedores con deuda vigente.
router.get('/por-pagar', async (req, res) => {
    res.json(await servicio.listarPorPagar(req.query));
});

// GET /api/pagos-documento/:id: historial y saldo calculado del documento.
router.get('/:id', async (req, res) => {
    res.json(await servicio.listar(req.params.id, req.query));
});

// POST /api/pagos-documento/:id: registra un abono sin sobrescribir los anteriores.
router.post('/:id', async (req, res) => {
    res.status(201).json(await servicio.registrar(req.params.id, req.body || {}, req.user.id_usuario));
});

module.exports = router;
