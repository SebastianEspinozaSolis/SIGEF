const { escalar, decimal } = require('./decimales');

// Conserva precisión y evita asignar una deuda a guías o notas de crédito.
function resumirPago(total, pagado = '0', tipoDocumento, totalNotasCredito) {
    if (!['factura', 'boleta'].includes(tipoDocumento)) {
        return { total_pagado: '0.00', saldo_pendiente: null, estado_pago: 'No aplica' };
    }
    const abonos = escalar(pagado, 2);
    const creditos = escalar(totalNotasCredito ?? '0', 2);
    const saldo = escalar(total, 2) - abonos - creditos;
    let estadoPago = 'Pendiente';
    if (saldo < 0n) estadoPago = 'Saldo a favor';
    else if (saldo === 0n) estadoPago = 'Pagada';
    else if (abonos + creditos > 0n) estadoPago = 'Parcialmente pagada';

    return {
        ...(totalNotasCredito !== undefined ? { total_notas_credito: decimal(creditos, 2) } : {}),
        total_pagado: decimal(abonos, 2),
        saldo_pendiente: decimal(saldo, 2),
        estado_pago: estadoPago,
    };
}

// Genera SQL; no ejecuta consultas. El alias del documento es una constante interna,
// nunca un dato del formulario. Conserva los redondeos de importesDocumento.js.
function totalBaseSql(aliasDocumento) {
    return `(
        SELECT CASE
            WHEN ${aliasDocumento}.tipo_documento = 'boleta' THEN importe
            ELSE importe + ROUND(importe * ${aliasDocumento}.tasa_iva / 100, 0)
        END
        FROM (
            SELECT general - ROUND(general * ${aliasDocumento}.descuento_pronto_pago / 100, 0) AS importe
            FROM (
                SELECT subtotal - ROUND(subtotal * ${aliasDocumento}.descuento_general / 100, 0) AS general
                FROM (
                    SELECT COALESCE(SUM(tercer_descuento.valor), 0) AS subtotal
                    FROM detalle_documento detalle
                    CROSS JOIN LATERAL (
                        SELECT ROUND(detalle.cantidad * (
                            CASE WHEN ${aliasDocumento}.tipo_documento = 'boleta'
                                THEN ROUND(detalle.costo_neto * (1 + ${aliasDocumento}.tasa_iva / 100), 0)
                                ELSE detalle.costo_neto
                            END
                        ), 0) AS valor
                    ) importe_base
                    CROSS JOIN LATERAL (
                        SELECT importe_base.valor - ROUND(importe_base.valor * detalle.descuento_1 / 100, 0) AS valor
                    ) primer_descuento
                    CROSS JOIN LATERAL (
                        SELECT primer_descuento.valor - ROUND(primer_descuento.valor * detalle.descuento_2 / 100, 0) AS valor
                    ) segundo_descuento
                    CROSS JOIN LATERAL (
                        SELECT segundo_descuento.valor - ROUND(segundo_descuento.valor * detalle.descuento_3 / 100, 0) AS valor
                    ) tercer_descuento
                    WHERE detalle.id_documento = ${aliasDocumento}.id_documento
                ) lineas
            ) generales
        ) importes
    )`;
}

// d es el documento de la consulta que incluye estos fragmentos; se conserva por compatibilidad.
// Una factura agrupada suma las guias; una NC utiliza su monto de correccion.
const totalDocumentoSql = `(
    CASE
        WHEN d.tipo_documento = 'nota_credito' AND d.monto_neto_correccion IS NOT NULL
            THEN ROUND(d.monto_neto_correccion, 0)
                + ROUND(ROUND(d.monto_neto_correccion, 0) * d.tasa_iva / 100, 0)
        WHEN EXISTS (
            SELECT 1 FROM documento_tributario guia WHERE guia.id_factura = d.id_documento
        ) THEN (
            SELECT COALESCE(SUM(${totalBaseSql('guia')}), 0)
            FROM documento_tributario guia
            WHERE guia.id_factura = d.id_documento
        )
        ELSE ${totalBaseSql('d')}
    END
)`;

// Recupera las guias y sus detalles para reconstruir el desglose de una factura.
const documentosGuiasSql = `COALESCE((
    SELECT json_agg(json_build_object(
        'tipo_documento', guia.tipo_documento,
        'descuento_general', guia.descuento_general,
        'descuento_pronto_pago', guia.descuento_pronto_pago,
        'tasa_iva', guia.tasa_iva,
        'detalles', COALESCE((
            SELECT json_agg(detalle_guia)
            FROM detalle_documento detalle_guia
            WHERE detalle_guia.id_documento = guia.id_documento
        ), '[]'::json)
    ))
    FROM documento_tributario guia
    WHERE guia.id_factura = d.id_documento
), '[]'::json)`;

// Las NC globales reducen deuda; no se confunden con pagos ni con recepciones.
const totalNotasCreditoSql = `COALESCE((
    SELECT SUM(
        ROUND(nota_credito.monto_neto_correccion, 0)
        + ROUND(ROUND(nota_credito.monto_neto_correccion, 0) * nota_credito.tasa_iva / 100, 0)
    )
    FROM documento_tributario nota_credito
    WHERE nota_credito.id_documento_referencia = d.id_documento
      AND nota_credito.tipo_documento = 'nota_credito'
), 0)`;

// Saldo pendiente = total del documento - pagos registrados - notas de credito.
const saldoDocumentoSql = `(
    ${totalDocumentoSql}
    - COALESCE((
        SELECT SUM(pago.monto)
        FROM pago_documento pago
        WHERE pago.id_documento = d.id_documento
    ), 0)
    - ${totalNotasCreditoSql}
)`;

// Misma reconstrucción que facturas-cliente: servicios y egresos netos al precio histórico.
const totalFacturaClienteSql = `(
    SELECT neto + ROUND(neto * d.tasa_iva / 100, 0)
    FROM (
        SELECT subtotal - ROUND(subtotal * d.descuento_general / 100, 0) AS neto
        FROM (
            SELECT COALESCE(SUM(importe), 0) AS subtotal
            FROM (
                SELECT ROUND(servicio.cantidad * servicio.precio_neto_unitario, 0) AS importe
                FROM detalle_presupuesto servicio
                JOIN obra ON obra.id_presupuesto = servicio.id_presupuesto
                WHERE obra.id_obra = d.id_obra

                UNION ALL

                SELECT ROUND(egreso_neto.cantidad_neta * ROUND(egreso_neto.precio_lista_vigente * 100 / 119, 0), 0)
                FROM (
                    SELECT movimiento.precio_lista_vigente,
                        movimiento.cantidad - COALESCE((
                            SELECT SUM(ABS(reversa.cantidad))
                            FROM movimiento_cardex reversa
                            WHERE reversa.id_movimiento_revertido = movimiento.id_movimiento
                              AND reversa.tipo_movimiento = 'REVERSA'
                        ), 0) AS cantidad_neta
                    FROM movimiento_cardex movimiento
                    WHERE movimiento.id_obra = d.id_obra
                      AND movimiento.tipo_movimiento = 'EGRESO'
                ) egreso_neto
                WHERE egreso_neto.cantidad_neta > 0
            ) lineas
        ) subtotales
    ) netos
)`;

module.exports = { resumirPago, totalDocumentoSql, totalFacturaClienteSql, documentosGuiasSql, totalNotasCreditoSql, saldoDocumentoSql };
