// Facturación de obras finalizadas y notas de crédito de clientes.
// El servicio recibe datos y devuelve resultados; las rutas manejan las peticiones HTTP.

const pool = require('../../db');
const ErrorHttp = require('../../utils/ErrorHttp');
const {idPositivo, texto, comprobarErrores, filtrosListado} = require('../../utils/catalogos');
const {fechaValida, uuidValido, folioValido} = require('../../utils/validaciones');
const {escalar, decimal} = require('../../utils/decimales');
const {calcular} = require('../../utils/importesDocumento');
const {registrarAuditoria} = require('../auditoria/service');
const {isDeepStrictEqual} = require('node:util');
const {totalFacturaClienteSql, totalNotasCreditoSql} = require('../../utils/pagos');

function porcentaje(valor = '0') {
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(String(valor)) || escalar(valor, 2) > 10000n) throw new ErrorHttp(400, 'Descuento inválido: usa un porcentaje entre 0 y 100');
    return decimal(escalar(valor, 2), 2);
}
// Valida los datos de la factura o de su nota de crédito; las líneas se reconstruyen en el servidor.
function validar(documento, nota = false) {
    const permitidos = ['folio', 'fecha_emision', 'observaciones', 'id_operacion', ...(nota ? ['monto_neto_correccion']: ['id_obra', 'fecha_vencimiento', 'descuento_general'])];
    if (Object.keys(documento).some(clave => !permitidos.includes(clave)))throw new ErrorHttp(400, 'Hay campos no permitidos');
    const errores = {};
    const folio = texto(documento.folio, 'folio', 10, errores);
    if (!folioValido(folio))errores.folio = 'Ingresa entre 1 y 10 dígitos, sin ceros iniciales';
    const observaciones = texto(documento.observaciones, 'observaciones', 2000, errores, nota);
    if (!fechaValida(documento.fecha_emision) || documento.fecha_emision.startsWith('0000'))errores.fecha_emision = 'Selecciona una fecha válida';
    // La emision de la factura no puede adelantarse al calendario de Santiago.
    const hoy = new Intl.DateTimeFormat('sv-SE', {timeZone: 'America/Santiago'}).format(new Date());
    if (!nota && fechaValida(documento.fecha_emision) && documento.fecha_emision > hoy)errores.fecha_emision = 'La fecha de emisión no puede ser posterior a hoy';
    if (!nota && (!fechaValida(documento.fecha_vencimiento) || documento.fecha_vencimiento < documento.fecha_emision))errores.fecha_vencimiento = 'Selecciona un vencimiento igual o posterior a la emisión';
    if (!uuidValido(documento.id_operacion))errores.id_operacion = 'Identificador de operación inválido';
    if (nota && (!/^\d{1,12}$/.test(String(documento.monto_neto_correccion)) || BigInt(documento.monto_neto_correccion) === 0n))errores.monto_neto_correccion = 'Ingresa una rebaja neta mayor que cero, en pesos enteros';
    comprobarErrores(errores);
    return {
        folio,
        observaciones,
        fecha_emision: documento.fecha_emision,
        ...(nota ? {monto_neto_correccion: String(documento.monto_neto_correccion)}:
        {
            id_obra: idPositivo(documento.id_obra),
            fecha_vencimiento: documento.fecha_vencimiento,
            descuento_general: porcentaje(documento.descuento_general)
        })
    };
}
const desdeObra =`FROM obra o JOIN presupuesto p ON p.id_presupuesto=o.id_presupuesto JOIN cliente c ON c.id_cliente=p.id_cliente`;
const columnasObra =`o.id_obra,o.nombre_obra,o.estado,o.id_presupuesto,p.id_cliente,p.estado AS estado_presupuesto,c.razon_social,c.rut_cliente`;
// Reúne servicios contratados y egresos netos de reversas; opcionalmente bloquea sus referencias.
async function fuentes(conexion, id, bloquear = false) {
    if (bloquear) {
        const previa = (await conexion.query('SELECT id_presupuesto FROM obra WHERE id_obra=$1', [id])).rows[0];
        if (!previa)throw new ErrorHttp(404, 'Obra no encontrada');
        await conexion.query('SELECT id_presupuesto FROM presupuesto WHERE id_presupuesto=$1 FOR UPDATE', [previa.id_presupuesto]);
    }
    const obra = (await conexion.query(`SELECT ${columnasObra} ${desdeObra} WHERE o.id_obra=$1${bloquear ? ' FOR UPDATE OF o': ''}`, [id])).rows[0];
    if (!obra)throw new ErrorHttp(404, 'Obra no encontrada');
    if (obra.estado !== 'Finalizada' || obra.estado_presupuesto !== 'Aprobado')throw new ErrorHttp(409, 'La factura requiere una obra finalizada y su presupuesto aprobado');
    if (bloquear) {
        await conexion.query('SELECT id_cliente FROM cliente WHERE id_cliente=$1 FOR SHARE', [obra.id_cliente]);
        await conexion.query(`SELECT a.id_articulo FROM articulo a WHERE a.id_articulo IN
            (SELECT id_articulo FROM movimiento_cardex WHERE id_obra=$1 AND tipo_movimiento='EGRESO') ORDER BY a.id_articulo FOR SHARE`, [id]);
        // Vuelve a leer la identidad una vez adquirido su bloqueo.
        const cliente = (await conexion.query('SELECT razon_social,rut_cliente FROM cliente WHERE id_cliente=$1', [obra.id_cliente])).rows[0];
        if (cliente)Object.assign(obra, cliente);
    }
    const servicios = (await conexion.query('SELECT id_detalle_presupuesto,descripcion,cantidad,precio_neto_unitario FROM detalle_presupuesto WHERE id_presupuesto=$1 ORDER BY id_detalle_presupuesto', [obra.id_presupuesto])).rows;
    if (!servicios.length)throw new ErrorHttp(409, 'El presupuesto necesita un detalle de servicios para facturar');
    const egresos = (await conexion.query(`SELECT m.id_movimiento,m.id_articulo,a.nombre,a.unidad_medida,m.precio_lista_vigente,
        m.cantidad-COALESCE((SELECT SUM(ABS(v.cantidad)) FROM movimiento_cardex v
            WHERE v.id_movimiento_revertido=m.id_movimiento AND v.tipo_movimiento='REVERSA'),0) AS cantidad_neta
        FROM movimiento_cardex m JOIN articulo a ON a.id_articulo=m.id_articulo
        WHERE m.id_obra=$1 AND m.tipo_movimiento='EGRESO' ORDER BY m.id_movimiento`, [id])).rows;
    if (egresos.some(movimiento => Number(movimiento.cantidad_neta) < 0 || movimiento.precio_lista_vigente == null))throw new ErrorHttp(409, 'Revisa cantidades y precios de los egresos antes de facturar');
    // El neto unitario del material cierra al peso antes de multiplicarlo por la cantidad.
    const detalles = [...servicios.map(servicio => ({...servicio, tipo: 'Servicio', unidad_medida: 'servicio'})),
        ...egresos.filter(movimiento => Number(movimiento.cantidad_neta) > 0).map(movimiento => ({
        ...movimiento,
        tipo: 'Material',
        descripcion: movimiento.nombre,
        cantidad: movimiento.cantidad_neta,
        precio_neto_unitario: decimal(((escalar(movimiento.precio_lista_vigente, 0) * 100n + 119n / 2n) / 119n) * 10000n, 4)
    }))];
    return {...obra, detalles: detalles.map(linea => ({...linea, subtotal: importes({detalles: [linea]}).subtotal}))};
}
// Calcula la factura con los precios netos de sus servicios y materiales y el IVA del documento.
function importes(documento) {
    return calcular({
        ...documento,
        tipo_documento: 'factura',
        tasa_iva: documento.tasa_iva ?? '19',
        descuento_pronto_pago: '0',
        descuento_general: documento.descuento_general || '0'
    },
        documento.detalles.map(linea => ({...linea, costo_neto: linea.precio_neto_unitario, descuento_1: '0', descuento_2: '0', descuento_3: '0'})));
}
// Agrupa solo la presentacion; conserva los subtotales redondeados de cada egreso.
function agruparMateriales(detalles) {
    const grupos = new Map(), salida = [];
    for (const linea of detalles) {
        if (linea.tipo !== 'Material') {
            salida.push(linea);
            continue;
        }
        const clave = `${linea.id_articulo}:${linea.unidad_medida}:${escalar(linea.precio_lista_vigente, 0)}`;
        const grupo = grupos.get(clave);
        if (grupo) {
            grupo.cantidad = decimal(escalar(grupo.cantidad, 3) + escalar(linea.cantidad, 3), 3);
            grupo.subtotal = decimal(escalar(grupo.subtotal, 2) + escalar(linea.subtotal, 2), 2);
            grupo.movimientos_origen.push(linea.id_movimiento);
        } else {
            const {id_movimiento, ...datos} = linea;
            const nuevo = {...datos, movimientos_origen: [id_movimiento]};
            grupos.set(clave, nuevo);
            salida.push(nuevo);
        }
    }
    return salida;
}
// Ofrece obras finalizadas con presupuesto aprobado que todavía no tienen factura.
async function obrasDisponibles(filtros = {}) {
    const {pagina, limite, patron, offset} = filtrosListado(filtros);
    const cliente = filtros.id_cliente ? idPositivo(filtros.id_cliente) : null;
    const filtroSql =`WHERE o.estado='Finalizada' AND p.estado='Aprobado' AND (o.nombre_obra ILIKE $1 OR c.razon_social ILIKE $1)
        AND ($2::int IS NULL OR p.id_cliente=$2)
        AND NOT EXISTS(SELECT 1 FROM documento_tributario d WHERE d.id_obra=o.id_obra AND d.id_proveedor IS NULL AND d.tipo_documento='factura')`;
    const total = (await pool.query(`SELECT COUNT(*) AS total ${desdeObra} ${filtroSql}`, [patron, cliente])).rows[0].total;
    const resultadoConsulta = await pool.query(`SELECT ${columnasObra} ${desdeObra} ${filtroSql} ORDER BY o.id_obra DESC LIMIT $3 OFFSET $4`, [patron, cliente, limite, offset]);
    return {registros: resultadoConsulta.rows, total: Number(total), pagina, limite};
}
// Calcula una vista previa con el descuento solicitado sin registrar la factura.
async function previsualizar(id, descuento) {
    const fuente = await fuentes(pool, idPositivo(id));
    const documento = {...fuente, descuento_general: porcentaje(descuento)};
    return {...documento, ...importes(documento), detalles: agruparMateriales(documento.detalles)};
}
async function listar(filtros = {}, exportar = false) {
    const {pagina, limite, patron, offset} = filtrosListado(filtros);
    const cliente = filtros.id_cliente ? idPositivo(filtros.id_cliente) : null;
    const estado = filtros.estado || 'todos';
    if (!['todos', 'pendientes', 'vencidas', 'pagadas'].includes(estado)) throw new ErrorHttp(400, 'Estado de cobranza invalido');
    const base =`WITH importes AS (
        SELECT d.id_documento,d.tipo_documento,d.folio,d.fecha_emision,d.fecha_vencimiento,d.id_obra,c.razon_social,c.rut_cliente,o.nombre_obra,
            CASE WHEN d.tipo_documento='factura' THEN ${totalFacturaClienteSql}
                ELSE ROUND(d.monto_neto_correccion,0)+ROUND(ROUND(d.monto_neto_correccion,0)*d.tasa_iva/100,0) END AS total,
            ${totalNotasCreditoSql} AS total_notas_credito,
            COALESCE((SELECT SUM(a.monto) FROM pago_documento a WHERE a.id_documento=d.id_documento),0) AS total_pagado
        FROM documento_tributario d JOIN obra o USING(id_obra) JOIN presupuesto p ON p.id_presupuesto=o.id_presupuesto JOIN cliente c ON c.id_cliente=p.id_cliente
        WHERE d.id_proveedor IS NULL AND d.tipo_documento IN ('factura','nota_credito')
        AND (d.folio ILIKE $1 OR c.razon_social ILIKE $1 OR o.nombre_obra ILIKE $1) AND ($2::int IS NULL OR p.id_cliente=$2)
    ), saldos AS (
        SELECT *,CASE WHEN tipo_documento='factura' THEN total-total_notas_credito-total_pagado END AS saldo_pendiente,
            fecha_vencimiento<(CURRENT_TIMESTAMP AT TIME ZONE 'America/Santiago')::date AS vencida FROM importes
    )`;
    const filtroSql =`WHERE ($3='todos' OR (tipo_documento='factura' AND
        (($3='pendientes' AND saldo_pendiente>0) OR ($3='vencidas' AND saldo_pendiente>0 AND vencida) OR ($3='pagadas' AND saldo_pendiente<=0))))`;
    const total = (await pool.query(`${base} SELECT COUNT(*) AS total FROM saldos ${filtroSql}`, [patron, cliente, estado])).rows[0].total;
    if (exportar && Number(total) > 10000) throw new ErrorHttp(413, 'La descarga supera 10.000 filas. Acota los filtros');
    const resultadoConsulta = await pool.query(`${base} SELECT * FROM saldos ${filtroSql} ORDER BY id_documento DESC LIMIT $4 OFFSET $5`, [patron, cliente, estado, exportar ? 10001: limite, exportar ? 0: offset]);
    if (exportar && resultadoConsulta.rows.length > 10000) throw new ErrorHttp(413, 'La descarga supera 10.000 filas. Acota los filtros');
    return {registros: resultadoConsulta.rows, total: Number(total), pagina, limite};
}
// Reconstruye el documento, sus notas de crédito, abonos y saldo usando la conexión recibida.
async function obtenerCon(conexion, id) {
    const documento = (await conexion.query(`SELECT d.*,p.id_cliente,c.razon_social,c.rut_cliente,o.nombre_obra,r.folio AS folio_referencia
        FROM documento_tributario d JOIN obra o ON o.id_obra=d.id_obra
        JOIN presupuesto p ON p.id_presupuesto=o.id_presupuesto JOIN cliente c ON c.id_cliente=p.id_cliente
        LEFT JOIN documento_tributario r ON r.id_documento=d.id_documento_referencia
        WHERE d.id_documento=$1 AND d.tipo_documento IN ('factura','nota_credito')`, [id])).rows[0];
    if (!documento)throw new ErrorHttp(404, 'Documento de cliente no encontrado');
    if (documento.tipo_documento === 'nota_credito')return {...documento, ...calcular(documento, []), detalles: []};
    const fuente = await fuentes(conexion, documento.id_obra);
    const totales = importes({...fuente, tasa_iva: documento.tasa_iva, descuento_general: documento.descuento_general});
    const notas = (await conexion.query("SELECT id_documento,folio,monto_neto_correccion,tasa_iva FROM documento_tributario WHERE id_documento_referencia=$1 AND id_proveedor IS NULL AND tipo_documento='nota_credito' ORDER BY id_documento", [id])).rows;
    const credito = notas.reduce((acumulado, notaCredito) => acumulado + escalar(calcular({...notaCredito, tipo_documento: 'nota_credito'}, []).total, 2), 0n);
    const pagado = (await conexion.query('SELECT COALESCE(SUM(monto),0) AS total FROM pago_documento WHERE id_documento=$1', [id])).rows[0]?.total || '0';
    const saldo = escalar(totales.total, 2) - credito - escalar(pagado, 2);
    return {
        ...documento,
        ...totales,
        detalles: agruparMateriales(fuente.detalles),
        notas,
        total_notas_credito: decimal(credito, 2),
        total_pagado: pagado,
        saldo_pendiente: decimal(saldo, 2)
    };
}
async function obtener(id) {
    return obtenerCon(pool, idPositivo(id));
}
// Registra una factura por obra y reconoce reintentos, sin descontar nuevamente materiales.
async function confirmar(entrada, usuario) {
    const datosDocumento = validar(entrada);
    usuario = idPositivo(usuario);
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`factura-cliente:${entrada.id_operacion.toLowerCase()}`]);
        const previa = (await client.query("SELECT id_usuario,valores_nuevos FROM registro_auditoria WHERE accion='FACTURAR_CLIENTE' AND valores_nuevos->>'id_operacion'=$1 ORDER BY id_auditoria LIMIT 1", [entrada.id_operacion.toLowerCase()])).rows[0];
        if (previa) {
            if (previa.id_usuario !== usuario || !isDeepStrictEqual(previa.valores_nuevos.solicitud, datosDocumento))throw new ErrorHttp(409, 'Esta confirmación ya se utilizó con otros datos');
            await client.query('COMMIT');
            return {id_documento: previa.valores_nuevos.id_documento, repetida: true};
        }
        const fuente = await fuentes(client, datosDocumento.id_obra, true);
        if ((await client.query("SELECT id_documento FROM documento_tributario WHERE id_obra=$1 AND id_proveedor IS NULL AND tipo_documento='factura'", [datosDocumento.id_obra])).rows.length)throw new ErrorHttp(409, 'La obra ya tiene una factura registrada');
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`folio-factura-cliente:${datosDocumento.folio}`]);
        if ((await client.query("SELECT id_documento FROM documento_tributario WHERE id_proveedor IS NULL AND tipo_documento='factura' AND folio=$1", [datosDocumento.folio])).rows.length)throw new ErrorHttp(409, 'Ese folio de factura ya está registrado');
        const totales = importes({...fuente, ...datosDocumento});
        const documento = (await client.query(`INSERT INTO documento_tributario (tipo_documento,folio,fecha_emision,fecha_vencimiento,observaciones,descuento_general,descuento_pronto_pago,tasa_iva,id_obra)
            VALUES ('factura',$1,$2,$3,$4,$5,0,19,$6) RETURNING *`, [datosDocumento.folio, datosDocumento.fecha_emision, datosDocumento.fecha_vencimiento, datosDocumento.observaciones, datosDocumento.descuento_general, datosDocumento.id_obra])).rows[0];
        await registrarAuditoria(client, {
            id_usuario: usuario,
            tabla_afectada: 'documento_tributario',
            id_registro_afectado: documento.id_documento,
            accion: 'FACTURAR_CLIENTE',
            valores_nuevos: {id_operacion: entrada.id_operacion.toLowerCase(), solicitud: datosDocumento, id_documento: documento.id_documento, total: totales.total}
        });
        await client.query('COMMIT');
        return {...documento, ...totales, detalles: agruparMateriales(fuente.detalles)};
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally{
        client.release();
    }
}
// Registra una rebaja de la factura sin superar neto ni saldo disponibles; no modifica el stock.
async function notaCredito(idFactura, entrada, usuario) {
    const id = idPositivo(idFactura), documento = validar(entrada, true);
    usuario = idPositivo(usuario);
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`nc-cliente:${entrada.id_operacion.toLowerCase()}`]);
        const solicitud = {id_factura: id, ...documento};
        const previa = (await client.query("SELECT id_usuario,valores_nuevos FROM registro_auditoria WHERE accion='NC_CLIENTE' AND valores_nuevos->>'id_operacion'=$1 ORDER BY id_auditoria LIMIT 1", [entrada.id_operacion.toLowerCase()])).rows[0];
        if (previa) {
            if (previa.id_usuario !== usuario || !isDeepStrictEqual(previa.valores_nuevos.solicitud, solicitud))throw new ErrorHttp(409, 'Esta confirmación ya se utilizó con otros datos');
            await client.query('COMMIT');
            return {id_documento: previa.valores_nuevos.id_documento, repetida: true};
        }
        await client.query("SELECT id_documento FROM documento_tributario WHERE id_documento=$1 AND id_proveedor IS NULL AND tipo_documento='factura' FOR UPDATE", [id]);
        const factura = await obtenerCon(client, id);
        if (factura.tipo_documento !== 'factura')throw new ErrorHttp(400, 'La referencia debe ser una factura de cliente');
        const totales = calcular({...documento, tipo_documento: 'nota_credito', tasa_iva: factura.tasa_iva}, []);
        const netoPrevio = factura.notas.reduce((acumulado, n) => acumulado + escalar(n.monto_neto_correccion, 2), 0n);
        if (escalar(documento.monto_neto_correccion, 2) + netoPrevio > escalar(factura.total_neto, 2) || escalar(totales.total, 2) > escalar(factura.saldo_pendiente, 2))throw new ErrorHttp(409, 'La rebaja supera el saldo disponible de la factura');
        const fechaFactura = factura.fecha_emision instanceof Date ? factura.fecha_emision.toLocaleDateString('sv-SE'): String(factura.fecha_emision).slice(0, 10);
        if (documento.fecha_emision < fechaFactura)throw new ErrorHttp(400, 'La nota no puede ser anterior a la factura');
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`folio-nc-cliente:${documento.folio}`]);
        if ((await client.query("SELECT id_documento FROM documento_tributario WHERE id_proveedor IS NULL AND tipo_documento='nota_credito' AND folio=$1", [documento.folio])).rows.length)throw new ErrorHttp(409, 'Ese folio de nota de crédito ya existe');
        const nota = (await client.query(`INSERT INTO documento_tributario (tipo_documento,folio,fecha_emision,observaciones,id_obra,id_documento_referencia,monto_neto_correccion,tasa_iva)
            VALUES ('nota_credito',$1,$2,$3,$4,$5,$6,$7) RETURNING id_documento`, [documento.folio, documento.fecha_emision, documento.observaciones, factura.id_obra, id, documento.monto_neto_correccion, factura.tasa_iva])).rows[0];
        await registrarAuditoria(client, {
            id_usuario: usuario,
            tabla_afectada: 'documento_tributario',
            id_registro_afectado: nota.id_documento,
            accion: 'NC_CLIENTE',
            valores_nuevos: {id_operacion: entrada.id_operacion.toLowerCase(), solicitud, id_documento: nota.id_documento, total: totales.total}
        });
        await client.query('COMMIT');
        return nota;
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally{
        client.release();
    }
}
module.exports = {listar, obrasDisponibles, previsualizar, confirmar, obtener, obtenerCon, notaCredito};
