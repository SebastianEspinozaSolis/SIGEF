// Archivo principal de la API
// Configura middlewares, registra rutas e inicia el servidor.
const config = require('./config'); // Configuración del servidor.
const express = require('express'); // Framework para definir la API.
const cors = require('cors'); // Control de los orígenes permitidos en el navegador.
const helmet = require('helmet'); // Cabeceras HTTP de seguridad.
const pool = require('./db'); // Pool de conexiones a PostgreSQL.
const ErrorHttp = require('./utils/ErrorHttp');

const app = express(); // Instancia de Express.

app.use(helmet());
// CORS controla los orígenes del navegador; las rutas aplican la autenticación y los roles.
app.use(cors({
  origin(origen, responder) {
    // Las peticiones sin Origin también pasan por los controles definidos en cada ruta.
    if (!origen || config.corsOrigins.includes(origen)) return responder(null, true);
    return responder(new ErrorHttp(403, 'Origen no permitido'));
  },
  methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  exposedHeaders: ['Retry-After'],
}));
// Las firmas de terreno requieren más espacio que los formularios del ERP.
app.use('/api/gamma', express.json({ limit: '1mb' }), require('./modules/gamma/routes'));
app.use(express.json()); // Permite leer el cuerpo JSON de las peticiones.

// Ruta de prueba: comprueba el servidor y la base de datos
app.get('/api/health', async (req, res) => {
  try {
    const resultadoRoles = await pool.query('SELECT COUNT(*) AS roles FROM rol');
    res.json({ estado: 'ok', roles: Number(resultadoRoles.rows[0].roles) });
  } catch (error) {
    console.error(error);
    res.status(500).json({ estado: 'error', mensaje: 'No se pudo consultar la base de datos' });
  }
});

// Rutas de los módulos.
app.use('/api/auth', require('./modules/auth/routes'));
app.use('/api/usuarios', require('./modules/usuarios/routes'));
app.use('/api/roles', require('./modules/roles/routes'));
app.use('/api/auditoria', require('./modules/auditoria/routes'));
// Alpha: fichas, catálogo, compras, movimientos e inventario físico.
app.use('/api/clientes', require('./modules/clientes/routes'));
app.use('/api/entregas-tecnicos', require('./modules/entregas-tecnicos/routes'));
app.use('/api/recepciones-compra', require('./modules/recepciones-compra/routes'));
app.use('/api/documentos-proveedor', require('./modules/documentos-proveedor/routes'));
app.use('/api/pagos-documento', require('./modules/pagos-documento/routes'));
app.use('/api/proveedores', require('./modules/proveedores/routes'));
app.use('/api/categorias', require('./modules/categorias/routes'));
app.use('/api/movimientos', require('./modules/movimientos/routes'));
app.use('/api/articulos', require('./modules/articulos/routes'));
app.use('/api/inventario-fisico', require('./modules/inventario-fisico/routes'));
app.use('/api/alertas', require('./modules/alertas/routes'));
app.use('/api/resumen', require('./modules/resumen/routes'));
// Beta: cotización y seguimiento inicial de obras.
app.use('/api/categorias-servicio', require('./modules/categorias-servicio/routes'));
app.use('/api/tareas-servicio', require('./modules/tareas-servicio/routes'));
app.use('/api/presupuestos', require('./modules/presupuestos/routes'));
app.use('/api/obras', require('./modules/obras/routes'));
app.use('/api/facturas-cliente', require('./modules/facturas-cliente/routes'));

// Convierte los errores en respuestas JSON para el frontend.
// Express reconoce este manejador por sus cuatro parámetros.
app.use((error, req, res, next) => {
  if (error.type === 'entity.too.large') return res.status(413).json({ mensaje: 'El contenido enviado es demasiado grande' });
  // Un JSON malformado es un error de la solicitud; no se devuelve su contenido ni el detalle del parser.
  if (error.type === 'entity.parse.failed') return res.status(400).json({ mensaje: 'El formato de los datos enviados no es válido' });
  // Los servicios lanzan estos errores para conservar los mensajes y estados esperados
  if (error instanceof ErrorHttp) {
    const respuesta = { mensaje: error.message };
    if (error.errores) respuesta.errores = error.errores;
    return res.status(error.status).json(respuesta);
  }
  console.error(error);
  res.status(500).json({ mensaje: 'Error interno del servidor' });
});

app.listen(config.port, () => console.log(`Servidor en http://localhost:${config.port}`));
