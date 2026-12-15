// Generación de informes PDF y Excel a partir de datos de los servicios.
// El servicio recibe datos y devuelve resultados; las rutas manejan las peticiones HTTP.

const ErrorHttp = require('../../utils/ErrorHttp');
const { calcularDetalle } = require('../../utils/importesDocumento');

const tipos = { factura: 'Factura', boleta: 'Boleta', guia_despacho: 'Guía de despacho', nota_credito: 'Nota de crédito' };
const movimientos = {
    INGRESO: 'Ingreso',
    EGRESO: 'Egreso',
    MERMA: 'Merma',
    AJUSTE: 'Ajuste',
    USO_INTERNO: 'Uso interno',
    DEVOLUCION_PROVEEDOR: 'Devolución a proveedor',
    REVERSA: 'Reversa'
};
const escapar = valor => String(valor ?? '—').replace(/[&<>"']/g, caracter => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[caracter]);
const { pesos } = require('../../utils/formatoImportes');
const unidadesPdf = { UN: 'Unidades', M: 'Metros', M2: 'Metros cuadrados', M3: 'Metros cúbicos', KG: 'Kilogramos', L: 'Litros', servicio: 'Servicio' };
const unidadPdf = valor => unidadesPdf[valor] || valor;

// Bloques comunes de presentación: reutilizan importes ya calculados por el módulo de origen.
function totalesPdf(titulo, filas) {
    return `<section class="bloque-totales"><h2>${escapar(titulo)}</h2><table class="totales"><tbody>${filas.map(([nombre, valor], indice) => `<tr${indice === filas.length - 1 ? ' class="total"' : ''}><td>${escapar(nombre)}</td><td class="numero">${escapar(pesos(valor))} CLP</td></tr>`).join('')}</tbody></table></section>`;
}
function observacionesPdf(texto, nota = false) {
    return texto ? `<section class="comentario"><h2>${nota ? 'Motivo de la nota de crédito' : 'Observaciones'}</h2><p class="observaciones">${escapar(texto)}</p></section>` : '';
}
// Da formato visual chileno a cantidades, sin alterar los cálculos del documento.
function decimal(valor) {
    if (valor == null) return '—';
    const [entero, fraccion = ''] = String(valor).split('.');
    const decimales = fraccion.replace(/0+$/, '');
    return `${entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}${decimales ? `,${decimales}` : ''}`;
}
function fecha(valor) {
    if (!valor) return '—';
    // pg entrega DATE como medianoche local; los JSON de agregados usan texto ISO.
    if (valor instanceof Date) return `${String(valor.getDate()).padStart(2, '0')}-${String(valor.getMonth() + 1).padStart(2, '0')}-${valor.getFullYear()}`;
    return String(valor).slice(0, 10).split('-').reverse().join('-');
}
function fechaHora(valor) {
    return valor ? new Date(valor).toLocaleString('es-CL', { timeZone: 'America/Santiago' }) : '—';
}

// Solo las plantillas internas aportan HTML; todo texto del documento se escapa.
function pagina(titulo, subtitulo, cuerpo, horizontal = false) {
    return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${escapar(titulo)}</title><style>
        *{box-sizing:border-box}html{background:#fff;color-scheme:light}body{background:#fff;font-family:Arial,sans-serif;color:#213347;font-size:12px;line-height:1.5;margin:0}
        header{display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #24588c;padding-bottom:14px;margin-bottom:22px}
        .marca{font-size:27px;letter-spacing:2px;font-weight:bold;color:#24588c}.empresa{font-size:10px;color:#526477}
        .sistema{font-size:11px;text-align:right}h1{font-size:21px;margin:0 0 4px}h2{font-size:13px;margin:20px 0 8px;color:#24588c}
        .subtitulo,.nota{color:#526477}.subtitulo{margin:0 0 16px}.datos{display:grid;grid-template-columns:1fr 1fr;gap:8px 22px;padding:14px;background:#f2f6fa;border-radius:5px}
        .datos b{display:block;font-size:9px;color:#526477;text-transform:uppercase}.datos span{font-size:11px}
        table{width:100%;border-collapse:collapse;margin:8px 0 16px;table-layout:auto}thead{display:table-header-group}
        th{background:#24588c;color:white;font-size:10px;text-align:left;padding:8px}td{padding:7px;border-bottom:1px solid #dde4eb;vertical-align:top;overflow-wrap:anywhere}
        tbody tr:nth-child(even){background:#f5f8fb}tr{break-inside:avoid}h2{break-after:avoid}
        .numero{text-align:right;white-space:nowrap;overflow-wrap:normal}.bloque-totales{width:65%;margin-left:auto;break-inside:avoid}.totales{width:100%;margin-left:auto}.totales td{padding:6px 9px}.total{background:#e3edf7!important;font-size:13px;font-weight:bold}
        .comentario{padding:12px 14px;border:1px solid #dde4eb;border-radius:5px;margin:16px 0}.comentario h2{margin:0 0 6px;font-size:11px;color:#526477}.comentario p{margin:0}
        .observacion-material{font-size:10px;color:#526477;white-space:pre-wrap;overflow-wrap:anywhere;margin:5px 0 0}
        .indicadores td:nth-child(2){white-space:nowrap;text-align:right;overflow-wrap:normal;font-weight:bold;min-width:95px}.indicadores td:first-child{width:30%}
        .tabla-amplia{font-size:10px}.tabla-amplia th,.tabla-amplia td{padding:6px}.estado{white-space:nowrap;overflow-wrap:normal}
        .informe-bodega table{font-size:12px}.informe-bodega th{font-size:11px}.informe-bodega .datos{grid-template-columns:1.2fr 1fr 1fr;margin-bottom:14px}
        .informe-bodega .datos span{font-size:12px}.indicadores-bodega{display:flex;gap:28px;margin:14px 0}.indicadores-bodega b{font-size:18px;display:block}.indicadores-bodega span{font-size:11px;color:#526477}
        .observaciones{white-space:pre-wrap;overflow-wrap:anywhere}.aviso{padding:10px 12px;background:#f2f6fa;border-left:3px solid #24588c;margin:14px 0}
        .barras{margin:10px 0 18px}.barra-fila{margin:8px 0}.barra-fila p{display:flex;justify-content:space-between;margin:0 0 3px}
        .pista{background:#e7edf3;height:9px}.barra{height:9px;background:#24588c}.negativa{background:#a01818}
        @page{size:A4 ${horizontal ? 'landscape' : 'portrait'}}footer{margin-top:20px;padding-top:10px;border-top:1px solid #ccd6df;font-size:9px;color:#526477}
        </style></head><body><header><div><div class="marca">FYAG</div><div class="empresa">Frío y Agroindustria SpA</div></div>
        <div class="sistema"><strong>SIGEF</strong><br>Gestión empresarial</div></header><h1>${escapar(titulo)}</h1><p class="subtitulo">${escapar(subtitulo)}</p>
        ${cuerpo}<footer>Documento generado por SIGEF · Importes expresados en CLP.</footer></body></html>`;
}

// Construye una tabla HTML escapando los textos y distinguiendo columnas numéricas y monetarias.
function tabla(titulo, columnas, filas, numericas = [], monetarias = []) {
    return `<h2>${escapar(titulo)}</h2>${!filas.length ? '<p class="nota">Sin registros.</p>' : `<table${columnas.length >= 7 ? ' class="tabla-amplia"' : ''}><thead><tr>${columnas.map(columna => `<th>${escapar(columna)}</th>`).join('')}</tr></thead><tbody>
        ${filas.map(fila => `<tr>${fila.map((valor, indice) => `<td${numericas.includes(indice) ? ' class="numero"' : columnas[indice] === 'Estado' ? ' class="estado"' : ''}>${escapar(columnas[indice] === 'Unidad' ? unidadPdf(valor) : monetarias.includes(indice) ? pesos(valor) : numericas.includes(indice) && valor != null ? decimal(valor) : valor)}</td>`).join('')}</tr>`).join('')}</tbody></table>`}`;
}

// Genera el comprobante interno del documento de proveedor, con descuentos y estado de pago.
function htmlDocumento(documento) {
    const esNota = documento.tipo_documento === 'nota_credito';
    const esBoleta = documento.tipo_documento === 'boleta';
    const datos = [['Proveedor', documento.razon_social], ['RUT', documento.rut_proveedor], ['Fecha de emisión', fecha(documento.fecha_emision)],
        ...(documento.tipo_documento === 'factura' ? [['Vencimiento', fecha(documento.fecha_vencimiento)]] : []), ['Fecha de registro', fechaHora(documento.fecha_ingreso)], ['Factura de referencia', documento.id_documento_referencia ? `Folio ${documento.folio_documento_referencia || documento.id_documento_referencia}` : '—']];
    const totales = esNota ? [['Neto de la correcci\u00f3n', documento.total_neto], [`IVA (${Number(documento.tasa_iva ?? 19)} %)`, documento.iva], ['Total a rebajar', documento.total]] : [[esBoleta ? 'Subtotal bruto (IVA incluido)' : 'Subtotal', documento.subtotal], ['Descuentos por producto', documento.descuento_productos], [esBoleta ? 'Bruto tras descuentos por producto' : 'Subtotal tras descuentos por producto', documento.neto_productos],
        [documento.es_factura_guias ? 'Descuentos generales incluidos en las guías' : `Descuento general (${decimal(documento.descuento_general)} %)`, documento.importe_descuento_general], [documento.es_factura_guias ? 'Descuentos por pronto pago incluidos en las guías' : `Descuento pronto pago (${decimal(documento.descuento_pronto_pago)} %)`, documento.importe_descuento_pronto_pago],
        ['Total neto', documento.total_neto], [`IVA ${esBoleta ? 'incluido ' : ''}(${decimal(documento.tasa_iva)} %)`, documento.iva], ['Total final', documento.total]];
    const pagos = [];
    if (documento.saldo_pendiente != null) {
        pagos.push(['Pagado', documento.total_pagado]);
        if (Number(documento.total_notas_credito) > 0) pagos.push(['Notas de cr\u00e9dito aplicadas', documento.total_notas_credito]);
        pagos.push(['Saldo pendiente', documento.saldo_pendiente]);
    }
    return pagina('Comprobante de registro', `${tipos[documento.tipo_documento] || documento.tipo_documento} · Folio ${documento.folio}`, `
        <div class="datos">${datos.map(([clave, valor]) => `<div><b>${escapar(clave)}</b><span>${escapar(valor)}</span></div>`).join('')}</div>
        ${esBoleta ? '<p>Pagada: pago incluido al registrar la boleta.</p>' : ''}
        ${documento.tipo_documento === 'guia_despacho' ? '<p>Importes referenciales. La guía no genera deuda.</p>' : ''}
        ${documento.es_factura_guias ? `<p>Factura de guías. Los importes incluyen los descuentos aplicados en cada guía. La recepción se realiza desde las guías: ${(documento.guias || []).map(guia => escapar(guia.folio)).join(', ')}.</p>` : ''}
        ${(documento.facturas_relacionadas || []).map(fila => `<p>Facturada en factura ${escapar(fila.folio)}.</p>`).join('')}
        ${esNota ? '' : `<h2>Materiales · importes ${esBoleta ? 'con IVA incluido' : 'sin IVA'}</h2>
        <table><thead><tr><th>Artículo / observaciones</th><th>Cantidad</th><th>Unidad</th><th>Costo ${esBoleta ? 'bruto' : 'neto'} unitario</th><th>Detalle del importe (CLP)</th></tr></thead><tbody>
        ${documento.detalles.map(linea => {
            const detalle = linea.desglose || calcularDetalle(linea, documento);
            return `<tr><td>${escapar(linea.articulo)}${linea.observaciones ? `<p class="observacion-material">${escapar(linea.observaciones)}</p>` : ''}</td>
                <td class="numero">${escapar(decimal(linea.cantidad))}</td><td>${escapar(unidadPdf(linea.unidad_medida))}</td><td class="numero">${escapar(pesos(esBoleta ? linea.costo_bruto : linea.costo_neto))}</td>
                <td><div>Subtotal producto: ${escapar(pesos(detalle.subtotal))}</div>
                    ${detalle.descuentos.map(elemento => `<div>Descuento ${elemento.orden} (${escapar(decimal(elemento.porcentaje))} %): −${escapar(pesos(elemento.importe))}</div>`).join('')}
                    ${detalle.descuentos.length ? `<div><b>${esBoleta ? 'Bruto' : 'Neto'} producto: ${escapar(pesos(detalle.total_neto))}</b></div>` : ''}</td></tr>`;
        }).join('')}</tbody></table>`}
        ${totalesPdf('Totales del documento', totales.filter(([nombre, valor]) => {
            if (/descuento/i.test(nombre) && Number(valor) === 0) return false;
            if (/tras descuentos por producto/.test(nombre) && Number(documento.descuento_productos) === 0) return false;
            return true;
        }))}
        ${pagos.length ? totalesPdf('Estado de pago', pagos) : ''}
        ${observacionesPdf(documento.observaciones, esNota)}
        <p class="aviso">Comprobante interno de SIGEF. No reemplaza el documento emitido por el proveedor.</p>`);
}

// Organiza indicadores y listados del resumen en secciones reutilizables por PDF y Excel.
function seccionesResumen(registro) {
    const indicadores = registro.indicadores;
    return [
        {
        nombre: 'Indicadores',
        columnas: ['Indicador', 'Valor', 'Alcance'],
        numericas: [1],
        filas: [
            ['Compras recibidas (CLP)', indicadores.compras_mes, 'Mes seleccionado · Sin IVA · Corregidas por reversas'],
            ['Presupuestos aprobados', indicadores.presupuestos_aprobados, 'Emitidos en el mes; estado actual'], ['Presupuestos pendientes', indicadores.presupuestos_pendientes, 'Emitidos en el mes; estado actual'],
            ['Servicios realizados', indicadores.servicios_realizados, 'Obras finalizadas con cierre en el mes; copia guardada'],
            ['Cuentas por pagar (CLP)', indicadores.cuentas_por_pagar, 'Facturas de proveedores menos abonos y NC; al refrescar'],
            ['Stock crítico', indicadores.stock_critico, 'Copia guardada'], ['Proveedores: por vencer', indicadores.facturas_por_vencer, 'Con deuda; hoy y proximos siete dias; al refrescar'],
            ['Proveedores: vencidas', indicadores.facturas_vencidas, 'Situación actual'], ['Obras en proceso', indicadores.obras_en_proceso, 'Situación actual'],
            ['Venta neta obras facturadas (CLP)', indicadores.venta_neta_obras_mes, 'Facturas emitidas en el mes; netos guardados'],
            ['NC netas de esas obras (CLP)', indicadores.nc_netas_obras_mes, 'Todas sus NC, incluso posteriores al mes; hasta el refresco'],
            ['Costo materiales de esas obras (CLP)', indicadores.costo_materiales_obras_mes, 'Costo historico neto de egresos, descontando reversas'],
            ['Resultado comercial parcial (CLP)', indicadores.resultado_parcial_obras_mes, 'Venta neta menos NC netas y materiales; excluye mano de obra, transporte y otros gastos; no es utilidad final'],
            ['Obras con resultado negativo', indicadores.obras_resultado_negativo_mes, 'Obras facturadas en el mes cuya venta tras NC no cubre materiales'],
            ['Facturado a clientes (CLP)', indicadores.ventas_mes, 'Facturas emitidas en el mes con IVA, sin restar NC; al refrescar'],
            ['NC de clientes del mes (CLP)', indicadores.notas_credito_clientes_mes, 'Notas de credito emitidas en el mes con IVA; al refrescar'],
            ['Cobros recibidos (CLP)', indicadores.cobros_mes, 'Abonos de clientes con fecha de pago en el mes; al refrescar'],
            ['Cuentas por cobrar (CLP)', indicadores.cuentas_por_cobrar, 'Saldo positivo menos abonos y NC; al refrescar'],
            ['Facturas de clientes vencidas', indicadores.facturas_clientes_vencidas, 'Facturas por cobrar anteriores a hoy; al refrescar'],
            ['Obras finalizadas facturadas', indicadores.obras_facturadas, 'Todos los meses; al refrescar'],
            ['Obras finalizadas sin facturar', indicadores.obras_sin_facturar, 'Todos los meses; al refrescar'],
        ]
    },
        {
        nombre: 'Compras',
        columnas: ['Mes', 'Costo neto recibido (CLP)'],
        numericas: [1],
        monetarias: [1],
        filas: registro.compras_por_mes.map(elemento => [elemento.mes, elemento.total])
    },
        {
        nombre: 'Presupuestos',
        columnas: ['Estado actual', 'Cantidad emitida en el mes'],
        numericas: [1],
        filas: registro.presupuestos.map(elemento => [elemento.estado, elemento.cantidad])
    },
        {
        nombre: 'Obras',
        columnas: ['Estado actual', 'Cantidad'],
        numericas: [1],
        filas: registro.obras.map(elemento => [elemento.estado, elemento.cantidad])
    },
        {
        nombre: 'Movimientos',
        columnas: ['Tipo', 'Registros del mes'],
        numericas: [1],
        filas: registro.movimientos.map(elemento => [movimientos[elemento.tipo] || elemento.tipo, elemento.cantidad])
    },
        {
        nombre: 'Stock critico',
        columnas: ['Código', 'Artículo', 'Unidad', 'Disponible', 'Mínimo'],
        numericas: [3, 4],
        filas: registro.stock_critico.map(elemento => [elemento.codigo_interno, elemento.nombre, elemento.unidad_medida, elemento.disponible, elemento.minimo])
    },
        {
        nombre: 'Vencimientos',
        columnas: ['Proveedor', 'Folio', 'Vencimiento', 'Saldo (CLP)'],
        numericas: [3],
        monetarias: [3],
        filas: registro.vencimientos.map(elemento => [elemento.razon_social, elemento.folio, fecha(elemento.fecha_vencimiento), elemento.saldo])
    },
        {
        nombre: 'Por cobrar',
        columnas: ['Cliente', 'Folio', 'Vencimiento', 'Saldo (CLP)'],
        numericas: [3],
        monetarias: [3],
        filas: (registro.cobros_pendientes || []).map(elemento => [elemento.razon_social, elemento.folio, fecha(elemento.fecha_vencimiento), elemento.saldo])
    },
        {
        nombre: 'Resultado obras',
        columnas: ['Obra', 'Cliente', 'Folio', 'Venta neta (CLP)', 'NC netas (CLP)', 'Costo materiales (CLP)', 'Resultado parcial (CLP)'],
        numericas: [3, 4, 5, 6],
        monetarias: [3, 4, 5, 6],
        filas: (registro.resultados_obras || []).map(elemento => [elemento.nombre_obra ? `${elemento.nombre_obra} (Obra #${elemento.id_obra})` : `Obra #${elemento.id_obra}`, elemento.razon_social, elemento.folio, elemento.venta_neta, elemento.notas_credito_netas, elemento.costo_materiales_neto, elemento.resultado_comercial_parcial])
    },
        {
        nombre: 'Materiales',
        columnas: ['Código', 'Artículo', 'Tipo', 'Cantidad neta', 'Unidad', 'Registros incluidos'],
        numericas: [3, 5],
        filas: registro.materiales.registros.map(elemento => [elemento.codigo_interno, elemento.nombre, movimientos[elemento.tipo] || elemento.tipo, elemento.cantidad, elemento.unidad_medida, elemento.registros])
    },
    ];
}

// Representa valores como barras HTML relativas al máximo de la serie.
function grafico(titulo, filas, moneda = false) {
    const maximo = Math.max(1, ...filas.map(fila => Math.abs(Number(fila[1]) || 0)));
    return `<h2>${escapar(titulo)}</h2><div class="barras">${filas.map(([clave, valor]) => `<div class="barra-fila"><p><span>${escapar(clave)}</span><b>${escapar(moneda ? pesos(valor) : decimal(valor))}</b></p>
        <div class="pista"><div class="barra${Number(valor) < 0 ? ' negativa' : ''}" style="width:${Math.abs(Number(valor) || 0) / maximo * 100}%"></div></div></div>`).join('')}</div>`;
}

// Construye la plantilla HTML del resumen mensual usando los datos ya calculados por su servicio.
function htmlResumen(registro) {
    const secciones = seccionesResumen(registro);
    const mesValido = /^\d{4}-(0[1-9]|1[0-2])$/.test(registro.mes);
    const periodo = mesValido ? new Date(`${registro.mes}-01T12:00:00Z`).toLocaleDateString('es-CL', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : registro.mes;
    return pagina('Resumen de gestión', 'Actividad mensual y situación actual', `
        <div class="datos">
            <div><b>Período del resumen</b><span>${escapar(periodo ? periodo.charAt(0).toUpperCase() + periodo.slice(1) : periodo)}</span></div>
            <div><b>Datos actualizados al</b><span>${escapar(fechaHora(registro.actualizado_en))}</span></div>
        </div>
        <p class="aviso">Actividad, stock y estados de obras: copia guardada. Finanzas guardadas; facturado incluye IVA y no descuenta NC. Por vencer: facturas de proveedores con deuda que vencen hoy o en los proximos siete dias.</p>
        <div class="indicadores">${tabla(secciones[0].nombre, secciones[0].columnas, secciones[0].filas.map(fila => [fila[0], fila[1] == null ? 'Pendiente' : fila[0].includes('(CLP)') ? pesos(fila[1]) : decimal(fila[1]), fila[2].replace(/; al refrescar|; copia guardada|; hasta el refresco/g, '')]))}</div>
        ${grafico('Compras recibidas · últimos seis meses · CLP sin IVA', registro.compras_por_mes.map(elemento => [elemento.mes, elemento.total]), true)}
        ${grafico('Presupuestos por estado', registro.presupuestos.map(elemento => [elemento.estado, elemento.cantidad]))}
        ${secciones.slice(1).map(seccion => tabla(seccion.nombre, seccion.columnas, seccion.filas, seccion.numericas, seccion.monetarias)).join('')}
        <p class="nota">Las cantidades de materiales se separan por artículo y unidad. Las reversas corrigen el tipo original en su fecha de registro; pueden producir netos negativos. Uso interno representa asignación.</p>`);
}

// Excel admite aproximadamente quince dígitos significativos; los importes mayores quedan como texto.
function numeroExcel(valor) {
    if (valor == null) return 'Pendiente';
    const texto = String(valor);
    if (!/^-?\d+(\.\d+)?$/.test(texto)) return texto;
    const significativos = texto.replace('-', '').replace('.', '').replace(/^0+/, '').replace(/0+$/, '');
    return significativos.length <= 15 && Number.isFinite(Number(texto)) ? Number(texto) : texto;
}

// Columnas tipadas: codigos/folios quedan como texto y las fechas conservan su calendario.
function fechaExcel(valor, instante = false) {
    if (!valor) return null;
    let partes;
    if (instante) {
        const partesFecha = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit'}).formatToParts(new Date(valor)).map(parteFecha => [parteFecha.type, parteFecha.value]));
        partes = [partesFecha.year, partesFecha.month, partesFecha.day];
    } else partes = valor instanceof Date ? [valor.getFullYear(), valor.getMonth() + 1, valor.getDate()] : String(valor).slice(0, 10).split('-');
    const fechaDocumento = new Date(Date.UTC(Number(partes[0]), Number(partes[1]) - 1, Number(partes[2])));
    return Number.isFinite(fechaDocumento.getTime()) ? fechaDocumento: null;
}
// Construye el libro Excel con filtros, columnas tipadas y formato de cada hoja.
function crearExcelTablas(titulo, tablas, contexto = {}) {
    const XLSX = require('xlsx'), libro = XLSX.utils.book_new();
    if (tablas.reduce((numero, tablaExportacion) => numero + tablaExportacion.registros.length, 0) > 10000) throw new ErrorHttp(413, 'El Excel supera 10.000 filas. Acota los filtros');
    // Presenta solo filtros aplicados, con etiquetas comprensibles y sin parametros de paginacion.
    const etiquetas = {
        q: 'Búsqueda',
        activo: 'Estado de artículos',
        critico: 'Solo stock crítico',
        desde: 'Desde',
        hasta: 'Hasta',
        estado: 'Estado de cobranza',
        id_categoria: 'Categoría',
        id_cliente: 'Cliente'
    };
    const estados = {pendientes: 'Con saldo pendiente', vencidas: 'Vencidas con saldo', pagadas: 'Sin deuda'};
    const detalles = Object.entries(contexto).filter(([clave, valor]) => valor != null && String(valor).trim() !== '' && valor !== 'todos' && !['pagina', 'limite'].includes(clave)).map(([clave, valorFiltro]) => {
        let valor = String(valorFiltro);
        if (clave === 'activo') valor = valor === 'true' ? 'Activos': 'Inactivos';
        if (clave === 'critico') valor = 'Sí';
        if (clave === 'estado') valor = estados[valor] || valor;
        if (clave === 'id_categoria') valor = tablas[0].registros[0]?.nombre_categoria || 'Categoría seleccionada';
        if (clave === 'id_cliente') valor = tablas[0].registros[0]?.razon_social || 'Cliente seleccionado';
        return [etiquetas[clave] || clave, valor];
    });
    const meta = [['Archivo', titulo], ['Generado', fechaHora(new Date())], ...detalles];
    for (const tablaExportacion of tablas) {
        const filas = tablaExportacion.registros.map(registro => tablaExportacion.columnas.map(([, campo, tipo]) => {
            const valor = typeof campo === 'function' ? campo(registro): registro[campo];
            if (valor == null || valor === '') return null;
            return ['n', 'q', 'decimal', 'clp'].includes(tipo) ? numeroExcel(valor): tipo === 'fecha' ? fechaExcel(valor): tipo === 'instante' ? fechaExcel(valor, true): String(valor);
        }));
        const hoja = XLSX.utils.aoa_to_sheet([tablaExportacion.columnas.map(columna => columna[0]), ...filas], {cellDates: true});
        tablaExportacion.columnas.forEach(([, , tipo], indiceColumna) => {
            for (let fila = 1;fila <= filas.length;fila++) {
                const celda = hoja[XLSX.utils.encode_cell({r: fila, c: indiceColumna})];
                if (!celda)continue;
                if (celda.t === 'd')celda.z = 'dd-mm-yyyy';
                // Muestra solo los decimales significativos, sin alterar el valor numerico.
                else if (celda.t === 'n') {
                    const maximo = tipo === 'decimal' ? 4: tipo === 'q' ? 3: 0;
                    const decimales = celda.v.toFixed(maximo).replace(/0+$/, '').split('.')[1]?.length || 0;
                    const formato = '#,##0' + (decimales ? '.' + '0'.repeat(decimales): '');
                    celda.z = maximo ?`${formato};-${formato};0`: tipo === 'clp' ? '#,##0': '0';
                }
            }
        });
        hoja['!cols'] = tablaExportacion.columnas.map((columna, indice) => ({wch: Math.min(55, Math.max(14, columna[0].length + 2, ...filas.map(fila => String(fila[indice] ?? '').length + 2)))}));
        hoja['!autofilter'] = {ref: hoja['!ref']};
        XLSX.utils.book_append_sheet(libro, hoja, tablaExportacion.nombre);
    }
    const informacion = XLSX.utils.aoa_to_sheet(meta);
    informacion['!cols'] = [{wch: 25}, {wch: 90}];
    XLSX.utils.book_append_sheet(libro, informacion, 'Información');
    return XLSX.write(libro, {type: 'buffer', bookType: 'xlsx', compression: true, cellDates: true});
}
const columnasDeuda = [['Proveedor', 'razon_social'], ['RUT proveedor', 'rut_proveedor'], ['Folio', 'folio'], ['Vencimiento', 'fecha_vencimiento', 'fecha'], ['Total (CLP)', 'total', 'clp'], ['Abonos (CLP)', 'total_pagado', 'clp'], ['NC (CLP)', 'total_notas_credito', 'clp'], ['Saldo (CLP)', 'saldo_pendiente', 'clp'], ['Estado', registro => registro.vencida ? 'Vencida': 'Sin vencer']];
function crearExcelExistencias(datos, filtros = {}) {
    return crearExcelTablas('Existencias de articulos', [{
        nombre: 'Existencias',
        registros: datos.registros,
        columnas: [
        ['Codigo interno', 'codigo_interno'], ['Codigo de barras', 'codigo_barras'], ['Articulo', 'nombre'], ['Categoria', 'nombre_categoria'], ['Unidad', 'unidad_medida'], ['Ubicacion', 'ubicacion_bodega'], ['Bodega o sector', 'bodega_sector'],
        ['Actual', 'stock_actual', 'q'], ['Comprometido', 'stock_comprometido', 'q'], ['Disponible', 'stock_disponible', 'q'], ['Minimo', 'stock_minimo', 'q'], ['Critico', registro => registro.stock_critico ? 'Si': 'No'], ['Estado', registro => registro.activo ? 'Activo': 'Inactivo'],
        ['PMP neto (CLP)', 'precio_pmp', 'decimal'], ['Ultimo costo compra neto (CLP)', 'ultimo_costo_compra', 'decimal'], ['Precio lista con IVA (CLP)', 'precio_lista', 'clp']]
    }], filtros);
}
function crearExcelCardex(datos, filtros = {}) {
    // Las reversas ya guardan su efecto con signo; las asignaciones no cambian el stock actual.
    const variacion = registro => registro.tipo_movimiento === 'USO_INTERNO' || (registro.tipo_movimiento === 'REVERSA' && registro.tipo_movimiento_original === 'USO_INTERNO')
        ? 0 : ['EGRESO', 'MERMA', 'DEVOLUCION_PROVEEDOR'].includes(registro.tipo_movimiento) ? - Number(registro.cantidad): Number(registro.cantidad);
    return crearExcelTablas('Cardex del articulo', [{
        nombre: 'Movimientos',
        registros: datos.registros,
        columnas: [
        ['Movimiento', 'id_movimiento'], ['Fecha Santiago', 'fecha_hora', 'instante'], ['Hora Santiago', registro => new Date(registro.fecha_hora).toLocaleTimeString('es-CL', {timeZone: 'America/Santiago', hour12: false})],
        ['Codigo interno', () => datos.articulo.codigo_interno], ['Articulo', () => datos.articulo.nombre], ['Tipo', registro => movimientos[registro.tipo_movimiento] || registro.tipo_movimiento], ['Cantidad', 'cantidad', 'q'], ['Variación de stock', variacion, 'q'], ['Unidad', () => datos.articulo.unidad_medida], ['Costo unitario neto (CLP)', 'costo_unitario', 'decimal'], ['Precio venta con IVA (CLP)', 'precio_lista_vigente', 'clp'],
        ['Responsable', registro =>`${registro.nombres || ''} ${registro.apellidos || ''}`.trim()], ['Receptor', registro =>`${registro.receptor_nombres || ''} ${registro.receptor_apellidos || ''}`.trim()], ['Obra', 'id_obra'], ['Movimiento origen', registro => registro.id_movimiento_revertido || registro.id_movimiento_origen], ['Justificacion', 'justificacion']]
    }], {...filtros, Regla: 'Variación de stock afecta al stock actual: ingresos suman, salidas restan y ajustes conservan su signo. Las reversas aplican el efecto contrario al original. Uso interno y su reversa valen cero porque solo cambian lo comprometido. Stock inicial del período + suma de variaciones = stock final del período; no representa el disponible en bodega.'});
}
function crearExcelDeudas(datos, filtros = {}) {
    return crearExcelTablas('Facturas de proveedores por pagar', [{nombre: 'Por pagar', registros: datos.registros, columnas: columnasDeuda}], filtros);
}
function crearExcelClientes(datos, filtros = {}) {
    return crearExcelTablas('Documentos y cobranza de clientes', [{
        nombre: 'Cobranza',
        registros: datos.registros,
        columnas: [
        ['Tipo', registro => tipos[registro.tipo_documento]], ['Folio', 'folio'], ['Cliente', 'razon_social'], ['RUT cliente', 'rut_cliente'], ['Obra', 'id_obra'], ['Nombre obra', 'nombre_obra'], ['Emision', 'fecha_emision', 'fecha'], ['Vencimiento', 'fecha_vencimiento', 'fecha'],
        ['Total con IVA (CLP)', 'total', 'clp'], ['NC con IVA (CLP)', 'total_notas_credito', 'clp'], ['Cobrado (CLP)', 'total_pagado', 'clp'], ['Saldo (CLP)', 'saldo_pendiente', 'clp'], ['Estado', registro => registro.tipo_documento !== 'factura' ? 'Rebaja por NC': Number(registro.saldo_pendiente) <= 0 ? 'Sin deuda': registro.vencida ? 'Vencida': 'Pendiente']]
    }], {...filtros, Regla: 'Las NC son rebajas, no ventas ni cobros. El saldo solo corresponde a facturas; no sumar totales de factura y NC como ventas.'});
}
function crearExcel(registro) {
    const resultado = {
        nombre: 'Resultado obras',
        registros: registro.resultados_obras || [],
        columnas: [['Obra', elemento => elemento.nombre_obra ? `${elemento.nombre_obra} (Obra #${elemento.id_obra})` : `Obra #${elemento.id_obra}`], ['Cliente', 'razon_social'], ['Folio', 'folio'], ['Venta neta (CLP)', 'venta_neta', 'clp'], ['NC netas (CLP)', 'notas_credito_netas', 'clp'], ['Costo materiales (CLP)', 'costo_materiales_neto', 'clp'], ['Resultado parcial (CLP)', 'resultado_comercial_parcial', 'clp']]
    };
    const porPagar = {
        nombre: 'Por pagar',
        registros: registro.por_pagar || registro.vencimientos.map(documento => ({...documento, saldo_pendiente: documento.saldo})),
        columnas: columnasDeuda.filter(columna => columna[1] !== 'rut_proveedor')
    };
    const porCobrar = {
        nombre: 'Por cobrar',
        registros: registro.cobros_pendientes || [],
        columnas: [['Cliente', 'razon_social'], ['Folio', 'folio'], ['Vencimiento', 'fecha_vencimiento', 'fecha'], ['Total (CLP)', 'total', 'clp'], ['Cobrado (CLP)', 'pagado', 'clp'], ['NC (CLP)', 'total_notas_credito', 'clp'], ['Saldo (CLP)', 'saldo', 'clp']]
    };
    const materiales = {
        nombre: 'Movimientos',
        registros: registro.materiales.registros,
        columnas: [['Codigo', 'codigo_interno'], ['Articulo', 'nombre'], ['Tipo', elemento => movimientos[elemento.tipo] || elemento.tipo], ['Cantidad neta', 'cantidad', 'q'], ['Unidad', 'unidad_medida'], ['Registros incluidos', 'registros', 'n']]
    };
    const stock = {
        nombre: 'Stock critico',
        registros: registro.stock_critico,
        columnas: [['Codigo', 'codigo_interno'], ['Articulo', 'nombre'], ['Unidad', 'unidad_medida'], ['Disponible', 'disponible', 'q'], ['Minimo', 'minimo', 'q']]
    };
    const indicadores = {
        nombre: 'Indicadores',
        registros: seccionesResumen(registro)[0].filas.map(fila => ({nombre: fila[0], valor: fila[1], alcance: fila[2]})),
        columnas: [['Indicador', 'nombre'], ['Valor', 'valor', 'q'], ['Alcance', 'alcance']]
    };
    return crearExcelTablas('Resumen para analisis', [resultado, porCobrar, porPagar, materiales, stock, indicadores], {
        Mes: registro.mes,
        'Copia guardada': fechaHora(registro.actualizado_en),
        'Actividad mensual': 'Resultado por obra y movimientos corresponden al mes seleccionado.',
        'Cuentas y stock': 'Situacion global al refresco, no limitada al mes seleccionado.',
        Regla: 'Datos materializados: no son en vivo. Resultado parcial neto, sin mano de obra, transporte u otros gastos. NC de obras hasta el refresco, incluso de meses posteriores.'
    });
}

let pdfEnCurso = 0;
// Convierte una plantilla HTML interna en PDF mediante Puppeteer y cierra sus recursos.
async function generarPdf(html) {
    if (pdfEnCurso >= 2) throw new ErrorHttp(429, 'Hay informes generándose. Intenta nuevamente en unos momentos');
    pdfEnCurso++;
    let navegador;
    try {
        const puppeteer = require('puppeteer');
        navegador = await puppeteer.launch({ headless: true, timeout: 30000 });
        const hoja = await navegador.newPage();
        await hoja.setJavaScriptEnabled(false);
        await hoja.setRequestInterception(true);
        hoja.on('request', solicitud => {
            solicitud.abort().catch (() => {});
        });
        await hoja.setContent(html, { waitUntil: 'load', timeout: 15000 });
        return Buffer.from(await hoja.pdf({
            format: 'A4',
            printBackground: true,
            timeout: 30000,
            preferCSSPageSize: true,
            margin: { top: '16mm', bottom: '19mm', left: '14mm', right: '14mm' },
            displayHeaderFooter: true,
            headerTemplate: '<span></span>',
            footerTemplate: '<div style="font-size:9px;width:100%;text-align:center;color:#526477">SIGEF · Página <span class="pageNumber"></span> de <span class="totalPages"></span></div>',
        }));
    } finally {
        try {
            if (navegador) await navegador.close();
        } finally {
            pdfEnCurso--;
        }
    }
}

// Presenta servicios, materiales, descuentos y totales de la factura o nota de crédito del cliente.
function htmlFacturaCliente(documento) {
    const nota = documento.tipo_documento === 'nota_credito';
    return pagina(nota ? 'Nota de crédito de cliente': 'Factura de cliente',`Folio ${documento.folio}`,`
        <div class="datos">${[['Cliente', documento.razon_social], ['RUT', documento.rut_cliente], ['Obra', documento.nombre_obra], ['Emisión', fecha(documento.fecha_emision)],
            ...(nota ? [['Factura de referencia', documento.folio_referencia]] : [['Vencimiento', fecha(documento.fecha_vencimiento)]])]
            .map(([clave, valor]) =>`<div><b>${escapar(clave)}</b><span>${escapar(valor)}</span></div>`).join('')}</div>
        ${nota ? '': tabla('Servicios y materiales · valores netos',
            ['Concepto', 'Tipo', 'Cantidad', 'Unidad', 'Precio neto unitario (CLP)', 'Subtotal neto (CLP)'], documento.detalles.map(linea => [linea.descripcion, linea.tipo, linea.cantidad, linea.unidad_medida, linea.precio_neto_unitario, linea.subtotal]), [2, 4, 5], [4, 5])}
        ${totalesPdf('Totales del documento', nota ? [['Neto de rebaja', documento.total_neto], [`IVA (${Number(documento.tasa_iva ?? 19)} %)`, documento.iva], ['Total a rebajar', documento.total]]:
            [['Subtotal neto', documento.subtotal], ...(Number(documento.importe_descuento_general) > 0 ? [[`Descuento (${decimal(documento.descuento_general)} %)`, documento.importe_descuento_general]] : []), ['Total neto', documento.total_neto], [`IVA (${Number(documento.tasa_iva ?? 19)} %)`, documento.iva], ['Total', documento.total]])}
        ${nota ? '' : totalesPdf('Estado de cobranza', [...(Number(documento.total_notas_credito) > 0 ? [['Notas de crédito aplicadas', documento.total_notas_credito]] : []), ['Abonos registrados', documento.total_pagado], ['Saldo pendiente', documento.saldo_pendiente]])}
        ${observacionesPdf(documento.observaciones, nota)}
        <p class="aviso">Registro interno de SIGEF. No reemplaza un documento tributario emitido ante el SII.</p>`);
}
// Presenta existencias e indicadores del informe de bodega junto con los movimientos del período.
function htmlBodega(documento) {
    return pagina('Informe de bodega', 'Existencias actuales y movimientos del período', `
        <div class="informe-bodega">
        <div class="datos">
            <div><b>Período de movimientos</b><span>Del ${escapar(fecha(documento.desde))} al ${escapar(fecha(documento.hasta))}</span></div>
            <div><b>Fecha de generación</b><span>${escapar(fechaHora(documento.generado_en))}</span></div>
            <div><b>Filtro de artículos</b><span>${escapar(documento.q || 'Todos los artículos')}</span></div>
        </div>
        <div class="indicadores-bodega"><div><b>${escapar(documento.indicadores.activos)}</b><span>Artículos activos</span></div>
            <div><b>${escapar(documento.indicadores.criticos)}</b><span>Con stock crítico</span></div>
            <div><b>${escapar(documento.indicadores.comprometidos)}</b><span>Con material comprometido</span></div></div>
        <p class="aviso">Las existencias son actuales, no el stock al cierre del período. Solo se muestran artículos activos en existencias; los movimientos incluyen también inactivos que coincidan con la búsqueda.</p>
        ${tabla('Existencias actuales — críticos primero', ['Código / artículo', 'Ubicación', 'Unidad', 'Actual', 'Comprometido', 'Disponible', 'Mínimo', 'Estado'],
            documento.existencias.map(articulo => [`${articulo.codigo_interno} — ${articulo.nombre}`,`${articulo.bodega_sector} / ${articulo.ubicacion_bodega}`, articulo.unidad_medida, articulo.stock_actual, articulo.stock_comprometido, articulo.disponible, articulo.stock_minimo, articulo.critico ? 'Crítico': 'Normal']), [3, 4, 5, 6])}
        <p class="aviso">Cantidades por artículo y tipo, sin sumar unidades diferentes. Las reversas registradas en el período descuentan del tipo original; el neto puede ser negativo si corrige otro período. AJUSTE conserva su signo. Uso interno es asignación al técnico; no se suma al egreso como consumo.</p>
        ${tabla('Movimientos netos del período', ['Código / artículo', 'Tipo', 'Unidad', 'Cantidad neta', 'Registros', 'Reversas incluidas'],
            documento.movimientos.map(movimiento => [`${movimiento.codigo_interno} — ${movimiento.nombre}`, movimientos[movimiento.tipo] || movimiento.tipo, movimiento.unidad_medida, movimiento.cantidad, movimiento.registros, movimiento.reversas]), [3, 4, 5])}</div>`, true);
}
module.exports = {
    crearExcelExistencias,
    crearExcelCardex,
    crearExcelDeudas,
    crearExcelClientes,
    htmlBodega,
    htmlDocumento,
    htmlFacturaCliente,
    htmlResumen,
    crearExcel,
    generarPdf
};
