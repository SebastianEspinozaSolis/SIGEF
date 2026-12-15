// Comprueba si una tarea contratada tiene unidades pendientes de completar.
// Ejemplo: si se contrataron 3 unidades y solo hay 2 hojas completadas, devuelve true.
// d es el detalle_presupuesto de la consulta que utiliza este fragmento SQL.
// No ejecuta consultas: obras y alertas lo incluyen en sus propias consultas.
const unidadesPendientesSql = `
    (
        SELECT COUNT(*)
        FROM hoja_de_servicio hoja
        WHERE hoja.id_detalle_presupuesto = d.id_detalle_presupuesto
          AND hoja.numero_unidad BETWEEN 1 AND d.cantidad
          AND hoja.estado = 'Completada'
    ) < d.cantidad
`;

module.exports = { unidadesPendientesSql };
