// Indicadores gerenciales y actualización de sus vistas materializadas.
// El servicio recibe datos y devuelve resultados; las rutas manejan las peticiones HTTP.

const pool = require('../../db');
const ErrorHttp = require('../../utils/ErrorHttp');
const { filtrosListado, idPositivo } = require('../../utils/catalogos');

// Consulta la copia materializada del mes y la situación financiera calculada en su último refresco.
async function obtener(filtros = {}, exportar = false) {
    const hoy = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Santiago' }).format(new Date());
    const mes = filtros.mes ?? hoy.slice(0, 7);
    if (typeof mes !== 'string' || !/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw new ErrorHttp(400, 'Selecciona un mes válido');
    const { pagina, limite, offset } = filtrosListado({ pagina: filtros.pagina, limite: 20 });
    // Una sola lectura mantiene coherentes tarjetas, gráficos y tablas.
    const resultadoConsulta = await pool.query(`WITH
        fechas AS (SELECT $1::date AS inicio, ($1::date + interval '1 month') AS fin,
            (SELECT (actualizado_en AT TIME ZONE 'America/Santiago')::date FROM mv_resumen_control) AS hoy),
        periodo AS (SELECT m.* FROM mv_resumen_movimientos m CROSS JOIN fechas f WHERE m.mes=f.inicio),
        compras AS (SELECT m.mes,m.compras_netas AS importe FROM mv_resumen_movimientos m CROSS JOIN fechas f
            WHERE m.mes>=f.inicio-interval '5 months' AND m.mes<f.fin),
        presupuestos AS (SELECT p.estado,p.cantidad FROM mv_resumen_presupuestos p CROSS JOIN fechas f WHERE p.mes=f.inicio),
        obras_estado AS (SELECT estado,SUM(cantidad)::int AS cantidad FROM mv_resumen_obras GROUP BY estado),
        criticos AS (SELECT * FROM mv_resumen_stock),
        deudas AS (SELECT * FROM mv_resumen_documentos WHERE id_proveedor IS NOT NULL AND tipo_documento='factura'),
        facturas_cliente AS (SELECT * FROM mv_resumen_documentos WHERE id_proveedor IS NULL AND tipo_documento='factura'),
        cobros AS (SELECT * FROM facturas_cliente),
        resultado_mes AS (SELECT d.* FROM facturas_cliente d CROSS JOIN fechas f WHERE d.fecha_emision>=f.inicio AND d.fecha_emision<f.fin),
        facturacion_obras AS (
            SELECT COALESCE(SUM(cantidad) FILTER (WHERE facturada),0)::int AS facturadas,
                COALESCE(SUM(cantidad) FILTER (WHERE NOT facturada),0)::int AS sin_facturar
            FROM mv_resumen_obras WHERE estado='Finalizada'
        ),
        por_vencer AS (SELECT d.* FROM deudas d CROSS JOIN fechas f
            WHERE d.tipo_documento='factura' AND d.saldo>0 AND d.fecha_vencimiento BETWEEN f.hoy AND f.hoy+7),
        materiales AS (SELECT p.id_articulo,p.codigo_interno,p.nombre,p.unidad_medida,p.tipo_efectivo AS tipo,
            SUM(p.cantidad)::text AS cantidad,SUM(p.registros)::int AS registros
            FROM periodo p GROUP BY p.id_articulo,p.codigo_interno,p.nombre,p.unidad_medida,p.tipo_efectivo)
        -- No construye ni transfiere el informe si supera el limite de filas.
        SELECT CASE WHEN $4::boolean AND (
            (SELECT COUNT(*) FROM materiales) + (SELECT COUNT(*) FROM criticos)
            + (SELECT COUNT(*) FROM por_vencer) + (SELECT COUNT(*) FROM cobros WHERE saldo>0) + (SELECT COUNT(*) FROM resultado_mes) + (SELECT COUNT(*) FROM deudas WHERE saldo>0) > 10000
        ) THEN NULL ELSE json_build_object(
            'actualizado_en',(SELECT actualizado_en FROM mv_resumen_control),
            'disponible_en',(SELECT actualizado_en+interval '5 minutes' FROM mv_resumen_control),
            'espera_segundos',(SELECT GREATEST(0,CEIL(EXTRACT(EPOCH FROM actualizado_en+interval '5 minutes'-clock_timestamp())))::int FROM mv_resumen_control),
            'indicadores',json_build_object(
                'venta_neta_obras_mes',COALESCE((SELECT SUM(venta_neta) FROM resultado_mes),0)::text,
                'nc_netas_obras_mes',COALESCE((SELECT SUM(notas_credito_netas) FROM resultado_mes),0)::text,
                'costo_materiales_obras_mes',COALESCE((SELECT SUM(costo_materiales_neto) FROM resultado_mes),0)::text,
                'resultado_parcial_obras_mes',COALESCE((SELECT SUM(resultado_comercial_parcial) FROM resultado_mes),0)::text,
                'obras_resultado_negativo_mes',(SELECT COUNT(*)::int FROM resultado_mes WHERE resultado_comercial_parcial<0),
                'ventas_mes',COALESCE((SELECT SUM(d.total) FROM facturas_cliente d CROSS JOIN fechas f WHERE d.fecha_emision>=f.inicio AND d.fecha_emision<f.fin),0)::text,
                'notas_credito_clientes_mes',COALESCE((SELECT SUM(d.total)
                    FROM mv_resumen_documentos d CROSS JOIN fechas f WHERE d.tipo_documento='nota_credito' AND d.id_proveedor IS NULL
                    AND d.fecha_emision>=f.inicio AND d.fecha_emision<f.fin),0)::text,
                'cobros_mes',COALESCE((SELECT SUM(a.monto) FROM facturas_cliente d
                    CROSS JOIN LATERAL jsonb_to_recordset(d.pagos_por_mes) AS a(mes date,monto numeric)
                    CROSS JOIN fechas f WHERE a.mes>=f.inicio AND a.mes<f.fin),0)::text,
                'cuentas_por_cobrar',COALESCE((SELECT SUM(saldo) FROM cobros WHERE saldo>0),0)::text,
                'facturas_clientes_vencidas',(SELECT COUNT(*)::int FROM cobros d CROSS JOIN fechas f WHERE d.saldo>0 AND d.fecha_vencimiento<f.hoy),
                'obras_facturadas',(SELECT facturadas FROM facturacion_obras),
                'obras_sin_facturar',(SELECT sin_facturar FROM facturacion_obras),
                'compras_mes',COALESCE((SELECT SUM(c.importe) FROM compras c CROSS JOIN fechas f WHERE c.mes>=f.inicio),0)::text,
                'presupuestos_aprobados',COALESCE((SELECT cantidad FROM presupuestos WHERE estado='Aprobado'),0),
                'presupuestos_pendientes',COALESCE((SELECT cantidad FROM presupuestos WHERE estado='Pendiente'),0),
                'cuentas_por_pagar',COALESCE((SELECT SUM(saldo) FROM deudas WHERE saldo>0),0)::text,
                'facturas_por_vencer',(SELECT COUNT(*)::int FROM por_vencer),
                'facturas_vencidas',(SELECT COUNT(*)::int FROM deudas d CROSS JOIN fechas f WHERE d.tipo_documento='factura' AND saldo>0 AND fecha_vencimiento<f.hoy),
                'stock_critico',(SELECT COUNT(*)::int FROM criticos),
                'obras_en_proceso',COALESCE((SELECT cantidad FROM obras_estado WHERE estado='En proceso'),0),
                'servicios_realizados',COALESCE((SELECT SUM(o.cantidad)::int FROM mv_resumen_obras o CROSS JOIN fechas f
                    WHERE o.estado='Finalizada' AND o.mes_cierre>=f.inicio AND o.mes_cierre<f.fin),0)),
            'compras_por_mes',COALESCE((SELECT json_agg(x ORDER BY x.mes) FROM (
                SELECT to_char(s.mes,'YYYY-MM') AS mes,COALESCE(SUM(c.importe),0)::text AS total
                FROM fechas f CROSS JOIN LATERAL generate_series(f.inicio-interval '5 months',f.inicio,interval '1 month') s(mes)
                LEFT JOIN compras c ON c.mes=s.mes
                GROUP BY s.mes) x),'[]'::json),
            'presupuestos',COALESCE((SELECT json_agg(p ORDER BY p.estado) FROM presupuestos p),'[]'::json),
            'obras',COALESCE((SELECT json_agg(o ORDER BY o.estado) FROM obras_estado o),'[]'::json),
            'movimientos',COALESCE((SELECT json_agg(x ORDER BY x.tipo) FROM (
                SELECT tipo_movimiento AS tipo,SUM(registros)::int AS cantidad FROM periodo GROUP BY tipo_movimiento) x),'[]'::json),
            'stock_critico',COALESCE((SELECT json_agg(x) FROM (
                SELECT id_articulo,codigo_interno,nombre,unidad_medida,disponible,minimo
                FROM criticos ORDER BY diferencia,id_articulo ${exportar ? '' : 'LIMIT 10'}) x),'[]'::json),
            'vencimientos',COALESCE((SELECT json_agg(x) FROM (
                SELECT id_documento,id_proveedor,folio,razon_social,fecha_vencimiento,saldo::text AS saldo
                FROM por_vencer ORDER BY fecha_vencimiento,id_documento ${exportar ? '' : 'LIMIT 10'}) x),'[]'::json),
            'cobros_pendientes',COALESCE((SELECT json_agg(x) FROM (
                SELECT id_documento,folio,razon_social,fecha_vencimiento,total::text,pagado::text,total_notas_credito::text,saldo::text AS saldo
                FROM cobros WHERE saldo>0 ORDER BY fecha_vencimiento,id_documento ${exportar ? '' : 'LIMIT 10'}) x),'[]'::json),
            'por_pagar',COALESCE((SELECT json_agg(x) FROM (
                SELECT d.id_documento,d.folio,d.razon_social,d.fecha_vencimiento,d.total::text,d.pagado::text AS total_pagado,
                    d.total_notas_credito::text,d.saldo::text AS saldo_pendiente,d.fecha_vencimiento<f.hoy AS vencida
                FROM deudas d CROSS JOIN fechas f WHERE d.saldo>0 ORDER BY d.fecha_vencimiento,d.id_documento ${exportar ? '' : 'LIMIT 10'}) x),'[]'::json),
            'resultados_obras',COALESCE((SELECT json_agg(x) FROM (
                SELECT id_documento,id_obra,nombre_obra,folio,razon_social,venta_neta::text,notas_credito_netas::text,
                    costo_materiales_neto::text,resultado_comercial_parcial::text
                FROM resultado_mes ORDER BY resultado_comercial_parcial,id_documento ${exportar ? '' : 'LIMIT 10'}) x),'[]'::json),
            'materiales',json_build_object('total',(SELECT COUNT(*)::int FROM materiales),
                'registros',COALESCE((SELECT json_agg(x) FROM (
                    SELECT * FROM materiales ORDER BY nombre,id_articulo,tipo LIMIT $2 OFFSET $3) x),'[]'::json))
        ) END AS resultado`, [`${mes}-01`, exportar ? null : limite, exportar ? 0 : offset, exportar]).catch (errorVistas);
    const datos = resultadoConsulta.rows[0].resultado;
    if (exportar && datos === null) throw new ErrorHttp(413, 'El informe supera el límite de 10.000 filas para una descarga');
    return { ...datos, mes,
        materiales: { ...datos.materiales, pagina, limite } };
}

// Consulta financiera autorizada por la ruta; nunca reconstruye los costos al abrir una obra.
async function obtenerResultadoObra(idObra) {
    const id = idPositivo(idObra);
    const resultadoConsulta = await pool.query(`SELECT c.actualizado_en,
        (SELECT json_build_object('id_documento',d.id_documento,'folio',d.folio,
            'venta_neta',d.venta_neta::text,'notas_credito_netas',d.notas_credito_netas::text,
            'costo_materiales_neto',d.costo_materiales_neto::text,'resultado_comercial_parcial',d.resultado_comercial_parcial::text,
            'total',d.total::text,'total_notas_credito',d.total_notas_credito::text,'pagado',d.pagado::text,'saldo',d.saldo::text)
        FROM mv_resumen_documentos d WHERE d.id_obra=$1 AND d.id_proveedor IS NULL AND d.tipo_documento='factura'
        ORDER BY d.id_documento LIMIT 1) AS factura
        FROM mv_resumen_control c`, [id]).catch (errorVistas);
    return resultadoConsulta.rows[0];
}

// Convierte errores de vistas ausentes o incompatibles en un mensaje de servicio no disponible.
function errorVistas(error) {
    if (['42P01', '55000', '42703'].includes(error.code)) throw new ErrorHttp(503, 'Las vistas del resumen faltan o necesitan actualizarse. Ejecuta db/actualizar_vista_resumen_nombre_obra.sql sin recrear las tablas.');
    throw error;
}

// Refresca las vistas juntas, con exclusión de actualizaciones simultáneas y espera mínima de cinco minutos.
async function actualizar() {
    const client = await pool.connect();
    let bloqueo = false, transaccion = false;
    try {
        // El bloqueo de sesion se toma antes de abrir la instantanea del refresco.
        const resultadoConsulta = await client.query('SELECT pg_try_advisory_lock(75273, 1) AS adquirido');
        bloqueo = resultadoConsulta.rows[0].adquirido;
        if (!bloqueo) throw new ErrorHttp(409, 'El resumen ya se esta actualizando. Intenta consultarlo en unos momentos.');
        await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
        transaccion = true;
        await client.query("SET LOCAL statement_timeout = '60s'");
        const estado = await client.query(`SELECT actualizado_en, actualizado_en+interval '5 minutes' AS disponible_en,
            clock_timestamp() >= actualizado_en+interval '5 minutes' AS permitido FROM mv_resumen_control`);
        if (!estado.rows[0].permitido) {
            await client.query('COMMIT');
            transaccion = false;
            return { ...estado.rows[0], actualizado: false };
        }
        // Los indices unicos permiten mantener disponible la version anterior.
        for (const vista of ['movimientos', 'documentos', 'stock', 'presupuestos', 'obras', 'control']) {
            await client.query(`REFRESH MATERIALIZED VIEW CONCURRENTLY mv_resumen_${vista}`);
        }
        const nuevo = await client.query(`SELECT actualizado_en, actualizado_en+interval '5 minutes' AS disponible_en
            FROM mv_resumen_control`);
        await client.query('COMMIT');
        transaccion = false;
        return { ...nuevo.rows[0], actualizado: true };
    } catch (error) {
        if (transaccion) await client.query('ROLLBACK');
        errorVistas(error);
    } finally {
        let errorLiberacion;
        if (bloqueo) {
            try {
                await client.query('SELECT pg_advisory_unlock(75273, 1)');
            }
            catch (error) {
                errorLiberacion = error;
            }
        }
        // Si no se pudo desbloquear, pg descarta la conexion y su bloqueo de sesion.
        client.release(errorLiberacion);
    }
}

module.exports = { obtener, actualizar, obtenerResultadoObra };
