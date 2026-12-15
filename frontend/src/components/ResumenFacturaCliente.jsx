import { cantidadVisible } from '../utils/movimientos';
/*
 * Presentación compartida del detalle y los importes de una factura de cliente.
 * Muestra los servicios, materiales y totales recibidos; permite conservar el mismo resumen entre pantallas.
 */

import { pesos } from '../utils/importes';

// Etiquetas de presentación; los códigos recibidos de la API se conservan.
const unidades = { UN: 'Unidad', M: 'Metro', M2: 'Metro cuadrado', M3: 'Metro cúbico', KG: 'Kilogramo', L: 'Litro', servicio: 'Servicio' };

export default function ResumenFacturaCliente({ datos }) {
    // Las notas de crédito muestran la rebaja global; las facturas, sus servicios y materiales.
    const esNotaCredito = datos.tipo_documento === 'nota_credito';
    return <>
        <dl className="presupuesto-datos">
            <div><dt>Cliente</dt><dd>{datos.razon_social}</dd></div>
            <div><dt>RUT</dt><dd>{datos.rut_cliente}</dd></div>
            <div><dt>Obra</dt><dd>{datos.nombre_obra || '—'}</dd></div>
            {datos.fecha_emision && <div><dt>Fecha de emisión</dt><dd>{String(datos.fecha_emision).slice(0,10).split('-').reverse().join('-')}</dd></div>}
            {datos.fecha_vencimiento && <div><dt>Fecha de vencimiento</dt><dd>{String(datos.fecha_vencimiento).slice(0,10).split('-').reverse().join('-')}</dd></div>}
        </dl>
        {!esNotaCredito && <div className="alpha-tabla"><table><caption>Servicios y materiales — valores netos</caption><thead><tr><th>Concepto</th><th>Tipo</th><th>Cantidad</th><th>Unidad</th><th>Precio neto unitario (CLP)</th><th>Subtotal neto (CLP)</th></tr></thead>
            <tbody>{datos.detalles.map((linea,indice)=><tr key={indice}><td>{linea.descripcion}</td><td>{linea.tipo}</td><td>{cantidadVisible(linea.cantidad)}</td><td>{unidades[linea.unidad_medida] || linea.unidad_medida}</td><td>{pesos(linea.precio_neto_unitario)}</td><td>{pesos(linea.subtotal)}</td></tr>)}</tbody></table></div>}
        <div className="alpha-resumen-totales">
            <section className="alpha-panel-totales"><h2>Totales del documento</h2><dl className="alpha-totales">
                {!esNotaCredito && <><div><dt>Subtotal neto</dt><dd>{pesos(datos.subtotal)} CLP</dd></div><div><dt>Descuento general ({datos.descuento_general} %)</dt><dd>{pesos(datos.importe_descuento_general)} CLP</dd></div></>}
                <div><dt>{esNotaCredito?'Neto de rebaja':'Total neto'}</dt><dd>{pesos(datos.total_neto)} CLP</dd></div>
                <div><dt>IVA ({Number(datos.tasa_iva ?? 19)} %)</dt><dd>{pesos(datos.iva)} CLP</dd></div>
                <div><dt>{esNotaCredito?'Total a rebajar':'Total'}</dt><dd>{pesos(datos.total)} CLP</dd></div>
            </dl></section>
            {datos.saldo_pendiente!=null && <section className="alpha-panel-totales"><h2>Estado de cobro</h2><dl className="alpha-totales">
                <div><dt>Notas de crédito</dt><dd>{pesos(datos.total_notas_credito)} CLP</dd></div>
                <div><dt>Abonos</dt><dd>{pesos(datos.total_pagado)} CLP</dd></div>
                <div><dt>Saldo por cobrar</dt><dd>{pesos(datos.saldo_pendiente)} CLP</dd></div>
            </dl></section>}
        </div>
    </>;
}
