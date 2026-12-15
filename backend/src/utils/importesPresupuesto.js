const ErrorHttp = require('./ErrorHttp');
const { escalar } = require('./decimales');

// Cada línea se redondea al peso; el IVA se aplica una vez al neto acumulado.
function calcularPresupuesto(detalles) {
    // La cantidad se convierte a milésimas: 1.5 pasa a 1500. Se multiplica por
    // el precio y se divide entre 1000; sumar 500 antes permite redondear al peso.
    // La n identifica enteros BigInt, usados para conservar precisión al calcular.
    const subtotal = detalles.reduce((suma, linea) => suma
        + (escalar(linea.cantidad, 3) * BigInt(linea.precio_neto_unitario) + 500n) / 1000n, 0n);
    // IVA del 19 % sobre el subtotal; sumar 50 antes de dividir entre 100 redondea al peso.
    const iva = (subtotal * 19n + 50n) / 100n;
    // Evita superar la capacidad del monto_total definido en la base de datos.
    if (subtotal + iva > 999999999999n) throw new ErrorHttp(400, 'El total del presupuesto supera el máximo permitido');
    // Se devuelven como texto para enviarlos sin perder precisión; no es formato visual.
    return { subtotal_neto: String(subtotal), iva: String(iva), monto_total: String(subtotal + iva) };
}

module.exports = { calcularPresupuesto };
