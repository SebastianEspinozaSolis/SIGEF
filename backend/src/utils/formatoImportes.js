// Prepara importes para mostrarlos en documentos con formato chileno:
// puntos para separar miles y sin decimales. Ejemplo: 1234567 -> 1.234.567.
// No convierte monedas ni modifica los valores utilizados en los calculos.
const formato = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 });

// Si no hay un importe, muestra una raya en su lugar.
function pesos(valor) { return valor == null || valor === '' ? '—' : formato.format(valor); }
module.exports = { pesos };
