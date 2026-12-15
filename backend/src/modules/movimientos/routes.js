// Movimientos del Cardex, asignaciones, reversas y valorización de existencias.
// Las rutas aplican permisos, reciben req y devuelven res; la lógica de negocio está en service.js.

const router = require('express').Router();
const config = require('../../config');
const { autenticar, autorizar } = require('../../middlewares/auth');
const servicio = require('./service');

// Todas las rutas de movimientos requieren autenticación y autorización de Bodega o Administrador General
router.use(autenticar, autorizar(config.roles.ADMIN, config.roles.BODEGA));

// GET /api/movimientos/receptores
router.get('/receptores', async (req, res) => {
    const receptores = await servicio.receptores(req.query);
    res.json(receptores);
});

// GET /api/movimientos/:idArticulo/referencias
router.get('/:idArticulo/referencias', async (req, res) => {
    const referencias = await servicio.referencias(req.params.idArticulo, req.query);
    res.json(referencias);
});

// GET /api/movimientos/:idArticulo/conteo/:idInventario: referencia vigente para ajuste.
router.get('/:idArticulo/conteo/:idInventario', async (req, res) => {
    res.json(await servicio.referenciaConteo(req.params.idArticulo, req.params.idInventario));
});

// POST /api/movimientos/:idArticulo
router.post('/:idArticulo', async (req, res) => {
    const movimiento = await servicio.registrar(req.params.idArticulo, req.body || {}, req.user.id_usuario);
    res.json(movimiento);
});

module.exports = router;
