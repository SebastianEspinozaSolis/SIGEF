const ErrorHttp = require('./ErrorHttp');
const { escalar, decimal } = require('./decimales');

// Calcula con enteros BigInt escalados. Los importes se manejan en centavos,
// pero se redondean a pesos completos y se devuelven como texto con dos decimales.
function redondear(numerador, divisor) {
    return (numerador + divisor / 2n) / divisor;
}

function redondearAPesos(importeEnCentavos) {
    return redondear(importeEnCentavos, 100n) * 100n;
}

function descontar(importeEnCentavos, porcentajeEscalado) {
    // El porcentaje tiene dos decimales: 10 % se representa como 1000n.
    // El divisor compensa esas escalas y el porcentaje; el descuento cierra al peso.
    const descuentoEnPesos = redondear(importeEnCentavos * porcentajeEscalado, 1000000n);
    return importeEnCentavos - descuentoEnPesos * 100n;
}

// Descuentos sucesivos sobre el importe ya redondeado de la etapa anterior.
function importesLinea(detalle) {
    // Cantidad con 3 decimales por costo con 4: el producto tiene una escala de 10^7.
    const importeSinRedondear = escalar(detalle.cantidad, 3) * escalar(detalle.costo_neto, 4);
    const subtotal = redondear(importeSinRedondear, 10000000n) * 100n;
    let neto = subtotal;
    const descuentos = [];
    for (const [indice, campo] of ['descuento_1', 'descuento_2', 'descuento_3'].entries()) {
        const porcentajeEscalado = escalar(detalle[campo], 2);
        const netoTrasDescuento = descontar(neto, porcentajeEscalado);
        if (porcentajeEscalado > 0n) {
            descuentos.push({
                orden: indice + 1,
                porcentaje: String(detalle[campo]),
                importe: decimal(neto - netoTrasDescuento, 2),
            });
        }
        neto = netoTrasDescuento;
    }
    return { subtotal, neto, descuentos };
}

// Retira el IVA fijo del 19 % de un costo bruto en pesos y conserva 4 decimales netos.
function convertirCostoBruto(costoBrutoEnPesos) {
    return decimal(redondear(escalar(costoBrutoEnPesos, 0) * 1000000n, 119n), 4);
}

// Agrega IVA al costo neto. Las escalas de costo y tasa suman 8 decimales.
function costoBruto(costoNeto, tasaIva = 19) {
    return redondear(escalar(costoNeto, 4) * (10000n + escalar(tasaIva, 2)), 100000000n).toString();
}

function lineaSegunDocumento(detalle, cabecera) {
    // En boletas, los descuentos se aplican sobre el precio con IVA incluido.
    return cabecera.tipo_documento === 'boleta'
        ? { ...detalle, costo_neto: costoBruto(detalle.costo_neto, cabecera.tasa_iva ?? 19) }
        : detalle;
}

function calcularDetalle(detalle, cabecera = {}) {
    const importes = importesLinea(lineaSegunDocumento(detalle, cabecera));
    return {
        subtotal: decimal(importes.subtotal, 2),
        total_neto: decimal(importes.neto, 2),
        descuentos: importes.descuentos,
    };
}
// Calcula descuentos por producto, general y pronto pago; después aplica IVA.
function calcular(cabecera, detalles) {
    if (cabecera.tipo_documento === 'nota_credito' && cabecera.monto_neto_correccion != null) {
        const neto = redondearAPesos(escalar(cabecera.monto_neto_correccion, 2));
        const iva = redondear(neto * escalar(cabecera.tasa_iva ?? 19, 2), 1000000n)*100n;
        return {
            subtotal: decimal(neto, 2),
            descuento_productos: '0.00',
            neto_productos: decimal(neto, 2),
            importe_descuento_general: '0.00',
            importe_descuento_pronto_pago: '0.00',
            total_neto: decimal(neto, 2),
            iva: decimal(iva, 2),
            total: decimal(neto + iva, 2),
        };
    }
    // Una factura de guias conserva los redondeos originales de cada documento.
    if (cabecera.documentos_guias?.length) {
        const totalesGuias = {};
        for (const guia of cabecera.documentos_guias) {
            for (const [campo, valor] of Object.entries(calcular(guia, guia.detalles))) {
                totalesGuias[campo] = (totalesGuias[campo] ?? 0n) + escalar(valor, 2);
            }
        }
        if (Object.values(totalesGuias).some(importe => importe > 99999999999999n)) {
            throw new ErrorHttp(400, 'El importe supera el maximo admitido');
        }
        return Object.fromEntries(
            Object.entries(totalesGuias).map(([campo, importe]) => [campo, decimal(importe, 2)])
        );
    }
    let subtotal = 0n;
    let netoLineas = 0n;
    for (const detalle of detalles) {
        const importes = importesLinea(lineaSegunDocumento(detalle, cabecera));
        subtotal += importes.subtotal;
        netoLineas += importes.neto;
    }
    const netoTrasDescuentoGeneral = descontar(netoLineas, escalar(cabecera.descuento_general, 2));
    let neto = descontar(netoTrasDescuentoGeneral, escalar(cabecera.descuento_pronto_pago, 2));
    const importeFinal = neto;
    const esBoleta = cabecera.tipo_documento === 'boleta';
    // En boletas se separa el IVA ya incluido; en facturas se agrega al neto.
    if (esBoleta) {
        neto = redondear(importeFinal * 100n, 10000n + escalar(cabecera.tasa_iva, 2)) * 100n;
    }
    const iva = esBoleta
        ? importeFinal - neto
        : redondear(neto * escalar(cabecera.tasa_iva, 2), 1000000n) * 100n;
    if ([subtotal, neto, iva, neto + iva].some(importe => importe > 99999999999999n)) {
        throw new ErrorHttp(400, 'El importe supera el máximo admitido');
    }
    return {
        subtotal: decimal(subtotal, 2),
        descuento_productos: decimal(subtotal - netoLineas, 2),
        neto_productos: decimal(netoLineas, 2),
        importe_descuento_general: decimal(netoLineas - netoTrasDescuentoGeneral, 2),
        importe_descuento_pronto_pago: decimal(netoTrasDescuentoGeneral - importeFinal, 2),
        total_neto: decimal(neto, 2),
        iva: decimal(iva, 2),
        total: decimal(neto + iva, 2),
    };
}

module.exports = { calcular, calcularDetalle, convertirCostoBruto, costoBruto };
