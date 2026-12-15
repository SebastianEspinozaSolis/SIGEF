// Catálogo de artículos, consulta del Cardex e informe de bodega.
// Las rutas aplican permisos, reciben req y devuelven res; la lógica de negocio está en service.js.

const router = require('express').Router();
const config = require('../../config');
const { autenticar, autorizar } = require('../../middlewares/auth');
const servicio = require('./service');
const exportaciones = require('../exportaciones/service');

// Administrador General y Bodega comparten el flujo completo de artículos.
router.use(autenticar, autorizar(config.roles.ADMIN, config.roles.BODEGA));

// Informe operativo en vivo; las fechas solo afectan a los movimientos.
router.get('/informe-bodega', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await servicio.obtenerInformeBodega(req.query));
});
// GET /api/articulos/informe-bodega/pdf
router.get('/informe-bodega/pdf', async (req, res) => {
    const datos = await servicio.obtenerInformeBodega(req.query);
    const pdf = await exportaciones.generarPdf(exportaciones.htmlBodega(datos));
    res.set('Cache-Control', 'no-store');
    res.type('application/pdf');
    res.attachment(`bodega-${datos.desde}-${datos.hasta}.pdf`);
    res.send(pdf);
});

// Exporta los mismos filtros sin limitarse a la pagina visible.
router.get('/excel', async (req, res) => {
    const datos = await servicio.listar(req.query, true);
    res.set('Cache-Control', 'no-store');
    res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.attachment('existencias.xlsx');
    res.send(exportaciones.crearExcelExistencias(datos, req.query));
});
// GET /api/articulos/:id/cardex/excel
router.get('/:id/cardex/excel', async (req, res) => {
    const datos = await servicio.listarCardex(req.params.id, req.query, true);
    res.set('Cache-Control', 'no-store');
    res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.attachment(`cardex-${datos.articulo.codigo_interno}.xlsx`);
    res.send(exportaciones.crearExcelCardex(datos, req.query));
});

// GET /api/articulos/obras
router.get('/obras', async (req, res) => {
    const obras = await servicio.listarObras(req.query);
    res.json(obras);
});

// GET /api/articulos
router.get('/', async (req, res) => {
    const articulos = await servicio.listar(req.query);
    res.json(articulos);
});

// GET /api/articulos/:id/cardex
router.get('/:id/cardex', async (req, res) => {
    const movimientos = await servicio.listarCardex(req.params.id, req.query);
    res.json(movimientos);
});

// GET /api/articulos/:id
router.get('/:id', async (req, res) => {
    const articulo = await servicio.obtener(req.params.id);
    res.json(articulo);
});

// POST /api/articulos
router.post('/', async (req, res) => {
    const articulo = await servicio.guardar(req.body || {}, req.user.id_usuario);
    res.status(201).json(articulo);
});

// PUT /api/articulos/:id
router.put('/:id', async (req, res) => {
    const articulo = await servicio.guardar(req.body || {}, req.user.id_usuario, req.params.id);
    res.json(articulo);
});

module.exports = router;
