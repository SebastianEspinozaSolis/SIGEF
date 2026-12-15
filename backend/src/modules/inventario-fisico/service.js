// Conteos de bodega y diferencias respecto de la referencia registrada.
// El servicio recibe datos y devuelve resultados; las rutas manejan las peticiones HTTP.

const pool = require('../../db');
const ErrorHttp = require('../../utils/ErrorHttp');
const { registrarAuditoria } = require('../auditoria/service');
const { idPositivo, filtrosListado, comprobarErrores } = require('../../utils/catalogos');
const { totalAjustadoConteoSql } = require('../movimientos/service');

// Los resúmenes se calculan desde los detalles, sin mantener columnas duplicadas.
function resumen(alias) {
    return `(SELECT COUNT(*)::int FROM detalle_inventario_fisico d WHERE d.id_inventario=${alias}.id_inventario) AS total_contados,
        (SELECT COUNT(*)::int FROM detalle_inventario_fisico d WHERE d.id_inventario=${alias}.id_inventario
         AND d.stock_fisico<>d.stock_sistema) AS total_con_diferencia`;
}

// Busca artículos para contar sin exponer costos ni exigir permiso de edición del catálogo.
async function listarArticulos(filtros = {}) {
    const { pagina, limite, patron, offset } = filtrosListado(filtros);
    const filtroSql = '(nombre ILIKE $1 OR codigo_interno ILIKE $1 OR codigo_barras ILIKE $1)';
    const total = await pool.query(`SELECT COUNT(*) AS total FROM articulo WHERE ${filtroSql}`, [patron]);
    const resultadoConsulta = await pool.query(
        `SELECT id_articulo, codigo_interno, nombre, unidad_medida FROM articulo
         WHERE ${filtroSql} ORDER BY nombre, id_articulo LIMIT $2 OFFSET $3`, [patron, limite, offset]
    );
    return { registros: resultadoConsulta.rows, total: Number(total.rows[0].total), pagina, limite };
}

async function listar(filtros = {}) {
    const { pagina, limite, offset } = filtrosListado(filtros);
    const valores = [];
    let filtroSql = '';
    if (filtros.estado !== undefined && filtros.estado !== '') {
        if (!['En proceso', 'Finalizado'].includes(filtros.estado)) throw new ErrorHttp(400, 'Estado inválido');
        valores.push(filtros.estado);
        filtroSql = 'WHERE estado = $1';
    }
    const total = await pool.query(`SELECT COUNT(*) AS total FROM inventario_fisico ${filtroSql}`, valores);
    const resultadoConsulta = await pool.query(
        `SELECT *, ${resumen('inventario_fisico')} FROM inventario_fisico ${filtroSql} ORDER BY fecha_conteo DESC, id_inventario DESC
         LIMIT $${valores.length + 1} OFFSET $${valores.length + 2}`, [...valores, limite, offset]
    );
    return { registros: resultadoConsulta.rows, total: Number(total.rows[0].total), pagina, limite };
}

async function obtener(idInventario) {
    const id = idPositivo(idInventario);
    // Una sola consulta mantiene coherentes la cabecera y los detalles de esta lectura.
    const resultadoConsulta = await pool.query(
        `SELECT i.*, ${resumen('i')},
            (SELECT MAX(a.fecha_hora) FROM registro_auditoria a
             WHERE a.tabla_afectada = 'inventario_fisico' AND a.id_registro_afectado = i.id_inventario
               AND a.accion = 'FINALIZAR_INVENTARIO') AS fecha_finalizacion,
            COALESCE((
            SELECT json_agg(fila ORDER BY fila.id_articulo) FROM (
                SELECT d.*, (d.stock_fisico - d.stock_sistema)::numeric(12,3) AS diferencia, a.codigo_interno, a.nombre, a.unidad_medida,
                    ${totalAjustadoConteoSql}::numeric(12,3) AS total_ajustado,
                    (d.stock_fisico-d.stock_sistema-${totalAjustadoConteoSql})::numeric(12,3) AS diferencia_pendiente,
                    (d.id_inventario=(SELECT reciente.id_inventario FROM detalle_inventario_fisico rd
                        JOIN inventario_fisico reciente USING(id_inventario)
                        WHERE rd.id_articulo=d.id_articulo AND reciente.estado='Finalizado'
                        ORDER BY COALESCE((SELECT MAX(ra.fecha_hora) FROM registro_auditoria ra
                            WHERE ra.tabla_afectada='inventario_fisico' AND ra.id_registro_afectado=reciente.id_inventario
                            AND ra.accion='FINALIZAR_INVENTARIO'),reciente.fecha_conteo) DESC,reciente.id_inventario DESC LIMIT 1)) AS es_ultimo_conteo
                FROM detalle_inventario_fisico d JOIN articulo a ON a.id_articulo = d.id_articulo
                WHERE d.id_inventario = i.id_inventario
            ) fila
         ), '[]'::json) AS detalles FROM inventario_fisico i WHERE i.id_inventario = $1`, [id]
    );
    if (!resultadoConsulta.rows[0]) throw new ErrorHttp(404, 'Inventario no encontrado');
    return resultadoConsulta.rows[0];
}

// Abre un conteo sin copiar el catálogo completo ni modificar existencias.
async function crear(idResponsable) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const resultadoConsulta = await client.query(
            `INSERT INTO inventario_fisico (id_usuario)
             VALUES ($1) RETURNING *, 0 AS total_contados, 0 AS total_con_diferencia`, [idResponsable]
        );
        const inventario = resultadoConsulta.rows[0];
        await registrarAuditoria(client, {
            id_usuario: idResponsable,
            tabla_afectada: 'inventario_fisico',
            id_registro_afectado: inventario.id_inventario,
            accion: 'CREAR_INVENTARIO',
            valores_nuevos: inventario,
        });
        await client.query('COMMIT');
        return inventario;
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

// El bloqueo de la cabecera impide guardar un conteo mientras se finaliza el inventario.
async function bloquearEnProceso(client, id, incluirResumen = false) {
    // Al finalizar se conserva el resumen anterior para la auditoría; guardar no lo necesita.
    const columnasResumen = incluirResumen ? `, ${resumen('inventario_fisico')}` : '';
    const resultadoConsulta = await client.query(`SELECT *${columnasResumen} FROM inventario_fisico WHERE id_inventario = $1 FOR UPDATE`, [id]);
    if (!resultadoConsulta.rows[0]) throw new ErrorHttp(404, 'Inventario no encontrado');
    if (resultadoConsulta.rows[0].estado !== 'En proceso') throw new ErrorHttp(409, 'El inventario ya está finalizado');
    return resultadoConsulta.rows[0];
}

// Guarda o corrige un artículo contado, conservando la referencia tomada en su primer registro.
async function guardarConteo(idInventario, idArticulo, datos, idResponsable) {
    const id = idPositivo(idInventario);
    const articulo = idPositivo(idArticulo);
    const errores = {};
    // Se permite contar cero y fracciones, con el mismo límite NUMERIC(12,3) del esquema.
    if (!['string', 'number'].includes(typeof datos.stock_fisico) ||
        !/^\d{1,9}(\.\d{1,3})?$/.test(String(datos.stock_fisico))) {
        errores.stock_fisico = 'Ingresa una cantidad no negativa, con hasta 3 decimales';
    }
    // La referencia y la diferencia se obtienen en el servidor, nunca desde el formulario.
    for (const campo of ['stock_sistema', 'diferencia', 'stock_actual', 'stock_comprometido', 'precio_pmp']) {
        if (Object.hasOwn(datos, campo)) errores[campo] = 'Este dato no se modifica desde el conteo';
    }
    comprobarErrores(errores);
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await bloquearEnProceso(client, id);
        const consulta = await client.query(
            'SELECT *, (stock_fisico - stock_sistema)::numeric(12,3) AS diferencia FROM detalle_inventario_fisico WHERE id_inventario = $1 AND id_articulo = $2', [id, articulo]
        );
        const anterior = consulta.rows[0] || null;
        // Lo asignado a técnicos está fuera de bodega y no se incluye en este conteo.
        // PostgreSQL resta con precisión decimal; FOR SHARE mantiene estable la referencia.
        const saldo = await client.query(`SELECT stock_actual, unidad_medida,
            (stock_actual - stock_comprometido)::numeric(12,3) AS stock_bodega
            FROM articulo WHERE id_articulo = $1 FOR SHARE`, [articulo]);
        if (!saldo.rows[0]) throw new ErrorHttp(404, 'Artículo no encontrado');
        // La unidad se consulta en la base: el formulario no decide si admite fracciones.
        if (saldo.rows[0].unidad_medida === 'UN' && !Number.isInteger(Number(datos.stock_fisico))) {
            throw new ErrorHttp(400, 'Hay datos inválidos', { stock_fisico: 'Este artículo se registra en unidades enteras' });
        }
        // Al corregir el conteo se conserva la referencia del primer registro de ese artículo.
        const referencia = anterior ? anterior.stock_sistema : saldo.rows[0].stock_bodega;
        const resultadoConsulta = await client.query(
            `INSERT INTO detalle_inventario_fisico
                (id_inventario, id_articulo, stock_sistema, stock_fisico)
             VALUES ($1, $2, $3::numeric, $4::numeric)
             ON CONFLICT (id_inventario, id_articulo) DO UPDATE
             SET stock_fisico = EXCLUDED.stock_fisico
             RETURNING *, (stock_fisico - stock_sistema)::numeric(12,3) AS diferencia`, [id, articulo, referencia, String(datos.stock_fisico)]
        );
        const detalle = resultadoConsulta.rows[0];
        await registrarAuditoria(client, {
            id_usuario: idResponsable,
            tabla_afectada: 'detalle_inventario_fisico',
            id_registro_afectado: detalle.id_detalle_inventario,
            accion: 'GUARDAR_CONTEO',
            valores_anteriores: anterior,
            valores_nuevos: detalle,
        });
        // Solo guarda evidencia: no crea movimientos Cardex ni cambia stock o PMP.
        await client.query('COMMIT');
        return detalle;
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

// Cierra el conteo y lo deja de solo lectura; los ajustes de stock se registran por separado.
async function finalizar(idInventario, idResponsable) {
    const id = idPositivo(idInventario);
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const anterior = await bloquearEnProceso(client, id, true);
        // Finalizar únicamente cierra el conteo; no aplica las diferencias al inventario real.
        const resultadoConsulta = await client.query(`UPDATE inventario_fisico SET estado = 'Finalizado' WHERE id_inventario = $1 RETURNING *, ${resumen('inventario_fisico')}`, [id]);
        const inventario = resultadoConsulta.rows[0];
        await registrarAuditoria(client, {
            id_usuario: idResponsable,
            tabla_afectada: 'inventario_fisico',
            id_registro_afectado: id,
            accion: 'FINALIZAR_INVENTARIO',
            valores_anteriores: anterior,
            valores_nuevos: inventario,
        });
        await client.query('COMMIT');
        return inventario;
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

module.exports = { listar, obtener, crear, guardarConteo, finalizar, listarArticulos };
