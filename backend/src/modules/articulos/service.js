// Catálogo de artículos, consulta del Cardex e informe de bodega.
// El servicio recibe datos y devuelve resultados; las rutas manejan las peticiones HTTP.

const pool = require('../../db');
const ErrorHttp = require('../../utils/ErrorHttp');
const { fechaValida } = require('../../utils/validaciones');
const { registrarAuditoria } = require('../auditoria/service');
const { texto, idPositivo, filtrosListado, comprobarErrores } = require('../../utils/catalogos');

const unidadesPermitidas = new Set(['UN', 'M', 'M2', 'M3', 'KG', 'L']);

// Saldos y PMP se protegen; el precio de lista es un dato comercial editable.
function validar(datos) {
    const errores = {};
    for (const campo of ['stock_actual', 'stock_comprometido', 'precio_pmp', 'ultimo_costo_compra', 'fecha_actualizacion_precio']) {
        if (Object.hasOwn(datos, campo)) errores[campo] = 'Este dato no se modifica desde el catálogo';
    }
    const articulo = {
        codigo_interno: texto(datos.codigo_interno, 'codigo_interno', 40, errores),
        codigo_barras: texto(datos.codigo_barras, 'codigo_barras', 60, errores),
        nombre: texto(datos.nombre, 'nombre', 150, errores),
        unidad_medida: texto(datos.unidad_medida, 'unidad_medida', 20, errores),
        ubicacion_bodega: texto(datos.ubicacion_bodega, 'ubicacion_bodega', 80, errores),
        bodega_sector: texto(datos.bodega_sector, 'bodega_sector', 80, errores),
        descripcion: texto(datos.descripcion, 'descripcion', 5000, errores, false),
    };
    if (!unidadesPermitidas.has(articulo.unidad_medida)) {
        errores.unidad_medida = 'Selecciona una unidad de medida del listado';
    }
    try {
        articulo.id_categoria = idPositivo(datos.id_categoria);
    }
    catch {
        errores.id_categoria = 'Selecciona una categoría válida';
    }
    if (!['string', 'number'].includes(typeof datos.precio_lista) || !/^\d{1,14}$/.test(String(datos.precio_lista))) {
        errores.precio_lista = 'Ingresa un precio en pesos enteros, no negativo y de hasta 14 dígitos';
    }
    articulo.precio_lista = String(datos.precio_lista);
    const minimo = datos.stock_minimo;
    // NUMERIC(12,3): hasta nueve enteros y tres decimales, sin redondeo silencioso.
    if (!['string', 'number'].includes(typeof minimo) || !/^\d{1,9}(\.\d{1,3})?$/.test(String(minimo))) {
        errores.stock_minimo = 'Ingresa un mínimo no negativo, con hasta 3 decimales';
    }
    if (!errores.stock_minimo && articulo.unidad_medida === 'UN' && !Number.isInteger(Number(minimo))) {
        errores.stock_minimo = 'Este artículo se registra en unidades enteras';
    }
    articulo.stock_minimo = String(minimo);
    if (datos.activo !== undefined && typeof datos.activo !== 'boolean') errores.activo = 'Estado inválido';
    articulo.activo = datos.activo ?? true;
    comprobarErrores(errores);
    return articulo;
}

// La resta se hace en PostgreSQL para conservar la precisión decimal.
const columnas = `a.id_articulo, a.codigo_interno, a.codigo_barras, a.nombre,
    a.id_categoria, c.nombre_categoria, a.unidad_medida, a.ubicacion_bodega,
    a.bodega_sector, a.descripcion, a.precio_lista, a.fecha_actualizacion_precio,
    (SELECT m.costo_unitario FROM movimiento_cardex m
        WHERE m.id_articulo=a.id_articulo AND m.tipo_movimiento='INGRESO' AND m.id_detalle_documento IS NOT NULL
        AND m.cantidad>COALESCE((SELECT SUM(abs(r.cantidad)) FROM movimiento_cardex r WHERE r.tipo_movimiento='REVERSA' AND r.id_movimiento_revertido=m.id_movimiento),0)
        ORDER BY m.fecha_hora DESC, m.id_movimiento DESC LIMIT 1) AS ultimo_costo_compra,
    a.stock_minimo, a.stock_actual, a.stock_comprometido, a.precio_pmp, a.activo,
    EXISTS (SELECT 1 FROM movimiento_cardex historial WHERE historial.id_articulo=a.id_articulo) AS tiene_movimientos,
    (a.stock_actual - a.stock_comprometido) AS stock_disponible,
    (a.stock_actual - a.stock_comprometido <= a.stock_minimo) AS stock_critico`;

async function listar(filtros = {}, exportar = false) {
    const { pagina, limite, patron, offset } = filtrosListado(filtros);
    const condiciones = ['(a.nombre ILIKE $1 OR a.codigo_interno ILIKE $1 OR a.codigo_barras ILIKE $1)'];
    const valores = [patron];
    if (filtros.id_categoria !== undefined && filtros.id_categoria !== '') {
        valores.push(idPositivo(filtros.id_categoria));
        condiciones.push(`a.id_categoria = $${valores.length}`);
    }
    if (filtros.activo !== undefined && filtros.activo !== '') {
        if (!['true', 'false'].includes(filtros.activo)) throw new ErrorHttp(400, 'Filtro de estado inválido');
        valores.push(filtros.activo === 'true');
        condiciones.push(`a.activo = $${valores.length}`);
    }
    if (filtros.critico !== undefined && filtros.critico !== '') {
        if (filtros.critico !== 'true') throw new ErrorHttp(400, 'Filtro de stock inválido');
        condiciones.push('a.stock_actual - a.stock_comprometido <= a.stock_minimo');
    }
    const filtroSql = condiciones.join(' AND ');
    const total = await pool.query(`SELECT COUNT(*) AS total FROM articulo a WHERE ${filtroSql}`, valores);
    if (exportar && Number(total.rows[0].total) > 10000) throw new ErrorHttp(413, 'La descarga supera 10.000 filas. Acota los filtros');
    const resultadoConsulta = await pool.query(
        `SELECT ${columnas} FROM articulo a LEFT JOIN categoria_articulo c ON c.id_categoria = a.id_categoria
         WHERE ${filtroSql} ORDER BY a.nombre, a.id_articulo LIMIT $${valores.length + 1} OFFSET $${valores.length + 2}`,
        [...valores, exportar ? 10001 : limite, exportar ? 0 : offset]
    );
    if (exportar && resultadoConsulta.rows.length > 10000) throw new ErrorHttp(413, 'La descarga supera 10.000 filas. Acota los filtros');
    return { registros: resultadoConsulta.rows, total: Number(total.rows[0].total), pagina, limite };
}

// Crea o edita el catálogo y audita el cambio, sin alterar los saldos del inventario.
async function guardar(datos, idResponsable, idArticulo) {
    const id = idArticulo === undefined ? null : idPositivo(idArticulo);
    const articulo = validar(datos);
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        let anterior = null;
        if (id !== null) {
            const resultadoConsulta = await client.query('SELECT * FROM articulo WHERE id_articulo = $1 FOR UPDATE', [id]);
            anterior = resultadoConsulta.rows[0];
            if (!anterior) throw new ErrorHttp(404, 'Artículo no encontrado');
            // El bloqueo del artículo también serializa esta revisión con su primer movimiento.
            if (anterior.unidad_medida !== articulo.unidad_medida) {
                const historial = await client.query('SELECT id_movimiento FROM movimiento_cardex WHERE id_articulo=$1 LIMIT 1', [id]);
                if (historial.rows.length) throw new ErrorHttp(409, 'La unidad de medida no puede cambiarse después del primer movimiento', {
                    unidad_medida: 'Este artículo ya tiene movimientos registrados.'
                });
            }
            if (['nombre', 'unidad_medida'].some(campo => anterior[campo] !== articulo[campo])) {
                const facturado = await client.query(`SELECT d.id_documento FROM documento_tributario d
                    JOIN movimiento_cardex m ON m.id_obra=d.id_obra WHERE d.id_proveedor IS NULL AND d.tipo_documento='factura'
                    AND m.tipo_movimiento='EGRESO' AND m.id_articulo=$1
                    AND m.cantidad-COALESCE((SELECT SUM(ABS(v.cantidad)) FROM movimiento_cardex v
                        WHERE v.id_movimiento_revertido=m.id_movimiento AND v.tipo_movimiento='REVERSA'),0)>0 LIMIT 1`, [id]);
                if (facturado.rows.length)throw new ErrorHttp(409, 'El nombre y la unidad respaldan facturas confirmadas y no pueden cambiarse');
            }
        }
        const valores = [articulo.codigo_interno, articulo.codigo_barras, articulo.nombre,
            articulo.id_categoria, articulo.unidad_medida, articulo.ubicacion_bodega,
            articulo.stock_minimo, articulo.activo, articulo.bodega_sector, articulo.descripcion, articulo.precio_lista];
        // Solo se actualizan los datos editables; se preservan los saldos y el PMP.
        const resultadoConsulta = id === null
            ? await client.query(`INSERT INTO articulo
                (codigo_interno, codigo_barras, nombre, id_categoria, unidad_medida, ubicacion_bodega, stock_minimo, activo, bodega_sector, descripcion, precio_lista)
                VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id_articulo`, valores)
            : await client.query(`UPDATE articulo SET codigo_interno=$1, codigo_barras=$2, nombre=$3,
                id_categoria=$4, unidad_medida=$5, ubicacion_bodega=$6, stock_minimo=$7, activo=$8,
                bodega_sector=$9, descripcion=$10,
                fecha_actualizacion_precio=CASE WHEN precio_lista IS DISTINCT FROM $11::numeric THEN now() ELSE fecha_actualizacion_precio END,
                precio_lista=$11
                WHERE id_articulo=$12 RETURNING id_articulo`, [...valores, id]);
        const idGuardado = resultadoConsulta.rows[0].id_articulo;
        const resultado = await client.query(`SELECT ${columnas} FROM articulo a
            LEFT JOIN categoria_articulo c ON c.id_categoria = a.id_categoria WHERE a.id_articulo = $1`, [idGuardado]);
        await registrarAuditoria(client, {
            id_usuario: idResponsable,
            tabla_afectada: 'articulo',
            id_registro_afectado: idGuardado,
            accion: id === null ? 'CREAR_ARTICULO' : 'EDITAR_ARTICULO',
            valores_anteriores: anterior,
            valores_nuevos: resultado.rows[0],
        });
        await client.query('COMMIT');
        return resultado.rows[0];
    } catch (error) {
        await client.query('ROLLBACK');
        if (error.code === '23505') throw new ErrorHttp(409, 'El código interno o de barras ya está registrado');
        if (error.code === '23503') throw new ErrorHttp(400, 'La categoría indicada no existe');
        throw error;
    } finally {
        client.release();
    }
}

// Consulta del historial por artículo, sin registrar, modificar ni revertir movimientos.
async function listarCardex(idArticulo, filtros = {}, exportar = false) {
    const id = idPositivo(idArticulo);
    const { pagina, limite, offset } = filtrosListado(filtros);
    const desde = filtros.desde || null, hasta = filtros.hasta || null;
    if ((desde && !fechaValida(desde)) || (hasta && !fechaValida(hasta)) || (desde && hasta && desde > hasta)) throw new ErrorHttp(400, 'Rango de fechas invalido');
    const filtroSql =`m.id_articulo = $1 AND ($2::date IS NULL OR m.fecha_hora>=($2::date::timestamp AT TIME ZONE 'America/Santiago'))
        AND ($3::date IS NULL OR m.fecha_hora<(($3::date+1)::timestamp AT TIME ZONE 'America/Santiago'))`;
    const ficha = await pool.query(
        `SELECT id_articulo, codigo_interno, nombre, unidad_medida, activo,
            stock_actual, stock_comprometido, (stock_actual - stock_comprometido) AS stock_disponible,
            (SELECT json_build_object('fecha_hora', m.fecha_hora, 'cantidad', m.cantidad)
             FROM movimiento_cardex m WHERE m.id_articulo = articulo.id_articulo AND m.tipo_movimiento = 'AJUSTE'
             ORDER BY m.fecha_hora DESC, m.id_movimiento DESC LIMIT 1) AS ultimo_ajuste
         FROM articulo WHERE id_articulo = $1`, [id]
    );
    if (!ficha.rows[0]) throw new ErrorHttp(404, 'Artículo no encontrado');
    const total = await pool.query(`SELECT COUNT(*) AS total FROM movimiento_cardex m WHERE ${filtroSql}`, [id, desde, hasta]);
    if (exportar && Number(total.rows[0].total) > 10000) throw new ErrorHttp(413, 'La descarga supera 10.000 filas. Acota las fechas');
    const resultadoConsulta = await pool.query(
        `SELECT m.*, u.nombres, u.apellidos,
            original.tipo_movimiento AS tipo_movimiento_original,
            original.cantidad AS cantidad_original,
            receptor.nombres AS receptor_nombres, receptor.apellidos AS receptor_apellidos
         FROM movimiento_cardex m
         JOIN usuario u ON u.id_usuario = m.id_usuario
         LEFT JOIN recepcion_material recepcion ON recepcion.id_recepcion=m.id_recepcion
         LEFT JOIN usuario receptor ON receptor.id_usuario=recepcion.id_usuario_receptor
         LEFT JOIN movimiento_cardex original ON original.id_movimiento=COALESCE(m.id_movimiento_revertido,m.id_movimiento_origen)
             AND original.id_articulo=m.id_articulo
         WHERE ${filtroSql}
         ORDER BY m.fecha_hora DESC, m.id_movimiento DESC LIMIT $4 OFFSET $5`, [id, desde, hasta, exportar ? 10001: limite, exportar ? 0: offset]
    );
    if (exportar && resultadoConsulta.rows.length > 10000) throw new ErrorHttp(413, 'La descarga supera 10.000 filas. Acota los filtros');
    return { articulo: ficha.rows[0], registros: resultadoConsulta.rows, total: Number(total.rows[0].total), pagina, limite };
}

// Selector de obras para el borrador de egreso; no modifica obras ni movimientos.
async function listarObras(filtros = {}) {
    const { pagina, limite, patron, offset } = filtrosListado(filtros);
    // El selector de egresos exige obra activa con materiales.
    const soloEgreso = filtros.para_egreso === 'true';
    const filtroSql = `(o.nombre_obra ILIKE $1 OR c.razon_social ILIKE $1)${soloEgreso ? " AND o.estado = 'En proceso' AND o.sin_materiales = FALSE" : ''}`;
    const total = await pool.query(`SELECT COUNT(*) AS total FROM obra o JOIN presupuesto p ON p.id_presupuesto=o.id_presupuesto JOIN cliente c ON c.id_cliente=p.id_cliente WHERE ${filtroSql}`, [patron]);
    const resultadoConsulta = await pool.query(`SELECT o.id_obra, o.nombre_obra, o.sin_materiales, c.razon_social AS cliente
        FROM obra o JOIN presupuesto p ON p.id_presupuesto=o.id_presupuesto JOIN cliente c ON c.id_cliente=p.id_cliente WHERE ${filtroSql}
        ORDER BY o.nombre_obra, o.id_obra LIMIT $2 OFFSET $3`, [patron, limite, offset]);
    return { registros: resultadoConsulta.rows, total: Number(total.rows[0].total), pagina, limite };
}

async function obtener(idArticulo) {
    const id = idPositivo(idArticulo);
    const resultadoConsulta = await pool.query(`SELECT ${columnas} FROM articulo a
        LEFT JOIN categoria_articulo c ON c.id_categoria=a.id_categoria WHERE a.id_articulo=$1`, [id]);
    if (!resultadoConsulta.rows[0]) throw new ErrorHttp(404, 'Artículo no encontrado');
    return resultadoConsulta.rows[0];
}

const LIMITE_FILAS_INFORME = 200;

// Existencias actuales y actividad del período comparten una sola instantánea de lectura.
async function obtenerInformeBodega(filtros = {}) {
    const { desde, hasta } = filtros;
    if (!fechaValida(desde) || !fechaValida(hasta)) throw new ErrorHttp(400, 'Selecciona fechas válidas');
    const dias = (Date.parse(hasta) - Date.parse(desde)) / 86400000 + 1;
    if (dias < 1 || dias > 30) throw new ErrorHttp(400, 'El período debe abarcar entre 1 y 30 días, contando ambas fechas');
    const { patron } = filtrosListado({ q: filtros.q });
    const resultadoConsulta = await pool.query(`WITH seleccion AS (
        SELECT id_articulo,codigo_interno,nombre,unidad_medida,ubicacion_bodega,bodega_sector,
            stock_actual,stock_comprometido,stock_actual-stock_comprometido AS disponible,stock_minimo,activo
        FROM articulo WHERE nombre ILIKE $3 OR codigo_interno ILIKE $3 OR codigo_barras ILIKE $3
    ), existencias AS (
        SELECT *,disponible<=stock_minimo AS critico FROM seleccion WHERE activo=true
    ), actividad AS (
        SELECT a.id_articulo,a.codigo_interno,a.nombre,a.unidad_medida,
            CASE WHEN m.tipo_movimiento='REVERSA' THEN original.tipo_movimiento ELSE m.tipo_movimiento END AS tipo,
            CASE WHEN m.tipo_movimiento='REVERSA' AND original.tipo_movimiento<>'AJUSTE'
                THEN -ABS(m.cantidad) ELSE m.cantidad END AS cantidad,
            m.tipo_movimiento='REVERSA' AS es_reversa
        FROM movimiento_cardex m JOIN seleccion a USING(id_articulo)
        LEFT JOIN movimiento_cardex original ON original.id_movimiento=m.id_movimiento_revertido
        WHERE m.fecha_hora >= ($1::date::timestamp AT TIME ZONE 'America/Santiago')
            AND m.fecha_hora < (($2::date+1)::timestamp AT TIME ZONE 'America/Santiago')
    ), movimientos AS (
        SELECT id_articulo,codigo_interno,nombre,unidad_medida,tipo,SUM(cantidad) AS cantidad,
            COUNT(*)::int AS registros,COUNT(*) FILTER (WHERE es_reversa)::int AS reversas
        FROM actividad GROUP BY id_articulo,codigo_interno,nombre,unidad_medida,tipo
    ), conteos AS (
        SELECT (SELECT COUNT(*)::int FROM existencias) AS activos,
            (SELECT COUNT(*)::int FROM existencias WHERE critico) AS criticos,
            (SELECT COUNT(*)::int FROM existencias WHERE stock_comprometido>0) AS comprometidos,
            (SELECT COUNT(*)::int FROM movimientos) AS filas_movimientos
    ) SELECT now() AS generado_en,row_to_json(c) AS indicadores,
        CASE WHEN c.activos+c.filas_movimientos<=$4 THEN
            COALESCE((SELECT json_agg(e ORDER BY e.critico DESC,e.codigo_interno) FROM existencias e),'[]'::json)
            ELSE '[]'::json END AS existencias,
        CASE WHEN c.activos+c.filas_movimientos<=$4 THEN
            COALESCE((SELECT json_agg(m ORDER BY m.codigo_interno,m.tipo) FROM movimientos m),'[]'::json)
            ELSE '[]'::json END AS movimientos FROM conteos c`, [desde, hasta, patron, LIMITE_FILAS_INFORME]);
    const datos = resultadoConsulta.rows[0];
    if (datos.indicadores.activos + datos.indicadores.filas_movimientos > LIMITE_FILAS_INFORME) {
        throw new ErrorHttp(413, 'El informe supera las 200 filas. Acota la búsqueda por artículo o el período; no se han recortado resultados');
    }
    return { ...datos, desde, hasta, q: (filtros.q || '').trim(), limite: LIMITE_FILAS_INFORME };
}


module.exports = { listar, obtener, guardar, listarCardex, listarObras, obtenerInformeBodega };
