const ErrorHttp = require('../../utils/ErrorHttp');
const { calcularDetalle } = require('../../utils/importesDocumento');

const tipos = { factura: 'Factura', boleta: 'Boleta', guia_despacho: 'Guía de despacho', nota_credito: 'Nota de crédito' };
const movimientos = { INGRESO: 'Ingreso', EGRESO: 'Egreso', MERMA: 'Merma', AJUSTE: 'Ajuste', USO_INTERNO: 'Uso interno', DEVOLUCION_PROVEEDOR: 'Devolución a proveedor', REVERSA: 'Reversa' };
const escapar = valor => String(valor ?? '—').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const { pesos } = require('../../utils/formatoImportes');
const unidadesPdf = { UN: 'Unidades', M: 'Metros', M2: 'Metros cuadrados', M3: 'Metros cúbicos', KG: 'Kilogramos', L: 'Litros', servicio: 'Servicio' };
const unidadPdf = valor => unidadesPdf[valor] || valor;

// Bloques comunes de presentación: reutilizan importes ya calculados por el módulo de origen.
function totalesPdf(titulo, filas) {
    return `<section class="bloque-totales"><h2>${escapar(titulo)}</h2><table class="totales"><tbody>${filas.map(([nombre, valor], i) => `<tr${i === filas.length - 1 ? ' class="total"' : ''}><td>${escapar(nombre)}</td><td class="numero">${escapar(pesos(valor))} CLP</td></tr>`).join('')}</tbody></table></section>`;
}
function observacionesPdf(texto, nota = false) {
    return texto ? `<section class="comentario"><h2>${nota ? 'Motivo de la nota de crédito' : 'Observaciones'}</h2><p class="observaciones">${escapar(texto)}</p></section>` : '';
}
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
function fechaHora(valor) { return valor ? new Date(valor).toLocaleString('es-CL', { timeZone: 'America/Santiago' }) : '—'; }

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

function tabla(titulo, columnas, filas, numericas = [], monetarias = []) {
    return `<h2>${escapar(titulo)}</h2>${!filas.length ? '<p class="nota">Sin registros.</p>' : `<table${columnas.length >= 7 ? ' class="tabla-amplia"' : ''}><thead><tr>${columnas.map(c => `<th>${escapar(c)}</th>`).join('')}</tr></thead><tbody>
        ${filas.map(f => `<tr>${f.map((v, i) => `<td${numericas.includes(i) ? ' class="numero"' : columnas[i] === 'Estado' ? ' class="estado"' : ''}>${escapar(columnas[i] === 'Unidad' ? unidadPdf(v) : monetarias.includes(i) ? pesos(v) : numericas.includes(i) && v != null ? decimal(v) : v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`}`;
}

function htmlDocumento(d) {
    const esNota = d.tipo_documento === 'nota_credito';
    const esBoleta = d.tipo_documento === 'boleta';
    const datos = [['Proveedor', d.razon_social], ['RUT', d.rut_proveedor], ['Fecha de emisión', fecha(d.fecha_emision)],
        ...(d.tipo_documento === 'factura' ? [['Vencimiento', fecha(d.fecha_vencimiento)]] : []), ['Fecha de registro', fechaHora(d.fecha_ingreso)], ['Factura de referencia', d.id_documento_referencia ? `Folio ${d.folio_documento_referencia || d.id_documento_referencia}` : '—']];
    const totales = esNota ? [['Neto de la correcci\u00f3n', d.total_neto], [`IVA (${Number(d.tasa_iva ?? 19)} %)`, d.iva], ['Total a rebajar', d.total]] : [[esBoleta ? 'Subtotal bruto (IVA incluido)' : 'Subtotal', d.subtotal], ['Descuentos por producto', d.descuento_productos], [esBoleta ? 'Bruto tras descuentos por producto' : 'Subtotal tras descuentos por producto', d.neto_productos],
        [d.es_factura_guias ? 'Descuentos generales incluidos en las guías' : `Descuento general (${decimal(d.descuento_general)} %)`, d.importe_descuento_general], [d.es_factura_guias ? 'Descuentos por pronto pago incluidos en las guías' : `Descuento pronto pago (${decimal(d.descuento_pronto_pago)} %)`, d.importe_descuento_pronto_pago],
        ['Total neto', d.total_neto], [`IVA ${esBoleta ? 'incluido ' : ''}(${decimal(d.tasa_iva)} %)`, d.iva], ['Total final', d.total]];
    const pagos = [];
    if (d.saldo_pendiente != null) {
        pagos.push(['Pagado', d.total_pagado]);
        if (Number(d.total_notas_credito) > 0) pagos.push(['Notas de cr\u00e9dito aplicadas', d.total_notas_credito]);
        pagos.push(['Saldo pendiente', d.saldo_pendiente]);
    }
    return pagina('Comprobante de registro', `${tipos[d.tipo_documento] || d.tipo_documento} · Folio ${d.folio}`, `
        <div class="datos">${datos.map(([k, v]) => `<div><b>${escapar(k)}</b><span>${escapar(v)}</span></div>`).join('')}</div>
        ${esBoleta ? '<p>Pagada: pago incluido al registrar la boleta.</p>' : ''}
        ${d.tipo_documento === 'guia_despacho' ? '<p>Importes referenciales. La guía no genera deuda.</p>' : ''}
        ${d.es_factura_guias ? `<p>Factura de guías. Los importes incluyen los descuentos aplicados en cada guía. La recepción se realiza desde las guías: ${(d.guias || []).map(g => escapar(g.folio)).join(', ')}.</p>` : ''}
        ${(d.facturas_relacionadas || []).map(f => `<p>Facturada en factura ${escapar(f.folio)}.</p>`).join('')}
        ${esNota ? '' : `<h2>Materiales · importes ${esBoleta ? 'con IVA incluido' : 'sin IVA'}</h2>
        <table><thead><tr><th>Artículo / observaciones</th><th>Cantidad</th><th>Unidad</th><th>Costo ${esBoleta ? 'bruto' : 'neto'} unitario</th><th>Detalle del importe (CLP)</th></tr></thead><tbody>
        ${d.detalles.map(l => {
            const detalle = l.desglose || calcularDetalle(l, d);
            return `<tr><td>${escapar(l.articulo)}${l.observaciones ? `<p class="observacion-material">${escapar(l.observaciones)}</p>` : ''}</td>
                <td class="numero">${escapar(decimal(l.cantidad))}</td><td>${escapar(unidadPdf(l.unidad_medida))}</td><td class="numero">${escapar(pesos(esBoleta ? l.costo_bruto : l.costo_neto))}</td>
                <td><div>Subtotal producto: ${escapar(pesos(detalle.subtotal))}</div>
                    ${detalle.descuentos.map(x => `<div>Descuento ${x.orden} (${escapar(decimal(x.porcentaje))} %): −${escapar(pesos(x.importe))}</div>`).join('')}
                    ${detalle.descuentos.length ? `<div><b>${esBoleta ? 'Bruto' : 'Neto'} producto: ${escapar(pesos(detalle.total_neto))}</b></div>` : ''}</td></tr>`;
        }).join('')}</tbody></table>`}
        ${totalesPdf('Totales del documento', totales.filter(([nombre, valor]) => {
            if (/descuento/i.test(nombre) && Number(valor) === 0) return false;
            if (/tras descuentos por producto/.test(nombre) && Number(d.descuento_productos) === 0) return false;
            return true;
        }))}
        ${pagos.length ? totalesPdf('Estado de pago', pagos) : ''}
        ${observacionesPdf(d.observaciones, esNota)}
        <p class="aviso">Comprobante interno de SIGEF. No reemplaza el documento emitido por el proveedor.</p>`);
}

function seccionesResumen(r) {
    const i = r.indicadores;
    return [
        { nombre: 'Indicadores', columnas: ['Indicador', 'Valor', 'Alcance'], numericas: [1], filas: [
            ['Compras recibidas (CLP)', i.compras_mes, 'Mes seleccionado · Sin IVA · Corregidas por reversas'],
            ['Presupuestos aprobados', i.presupuestos_aprobados, 'Emitidos en el mes; estado actual'], ['Presupuestos pendientes', i.presupuestos_pendientes, 'Emitidos en el mes; estado actual'],
            ['Servicios realizados', i.servicios_realizados, 'Obras finalizadas con cierre en el mes; copia guardada'],
            ['Cuentas por pagar (CLP)', i.cuentas_por_pagar, 'Facturas de proveedores menos abonos y NC; al refrescar'],
            ['Stock crítico', i.stock_critico, 'Copia guardada'], ['Proveedores: por vencer', i.facturas_por_vencer, 'Con deuda; hoy y proximos siete dias; al refrescar'],
            ['Proveedores: vencidas', i.facturas_vencidas, 'Situación actual'], ['Obras en proceso', i.obras_en_proceso, 'Situación actual'],
            ['Venta neta obras facturadas (CLP)', i.venta_neta_obras_mes, 'Facturas emitidas en el mes; netos guardados'],
            ['NC netas de esas obras (CLP)', i.nc_netas_obras_mes, 'Todas sus NC, incluso posteriores al mes; hasta el refresco'],
            ['Costo materiales de esas obras (CLP)', i.costo_materiales_obras_mes, 'Costo historico neto de egresos, descontando reversas'],
            ['Resultado comercial parcial (CLP)', i.resultado_parcial_obras_mes, 'Venta neta menos NC netas y materiales; excluye mano de obra, transporte y otros gastos; no es utilidad final'],
            ['Obras con resultado negativo', i.obras_resultado_negativo_mes, 'Obras facturadas en el mes cuya venta tras NC no cubre materiales'],
            ['Facturado a clientes (CLP)', i.ventas_mes, 'Facturas emitidas en el mes con IVA, sin restar NC; al refrescar'],
            ['NC de clientes del mes (CLP)', i.notas_credito_clientes_mes, 'Notas de credito emitidas en el mes con IVA; al refrescar'],
            ['Cobros recibidos (CLP)', i.cobros_mes, 'Abonos de clientes con fecha de pago en el mes; al refrescar'],
            ['Cuentas por cobrar (CLP)', i.cuentas_por_cobrar, 'Saldo positivo menos abonos y NC; al refrescar'],
            ['Facturas de clientes vencidas', i.facturas_clientes_vencidas, 'Facturas por cobrar anteriores a hoy; al refrescar'],
            ['Obras finalizadas facturadas', i.obras_facturadas, 'Todos los meses; al refrescar'],
            ['Obras finalizadas sin facturar', i.obras_sin_facturar, 'Todos los meses; al refrescar'],
        ] },
        { nombre: 'Compras', columnas: ['Mes', 'Costo neto recibido (CLP)'], numericas: [1], monetarias: [1], filas: r.compras_por_mes.map(x => [x.mes, x.total]) },
        { nombre: 'Presupuestos', columnas: ['Estado actual', 'Cantidad emitida en el mes'], numericas: [1], filas: r.presupuestos.map(x => [x.estado, x.cantidad]) },
        { nombre: 'Obras', columnas: ['Estado actual', 'Cantidad'], numericas: [1], filas: r.obras.map(x => [x.estado, x.cantidad]) },
        { nombre: 'Movimientos', columnas: ['Tipo', 'Registros del mes'], numericas: [1], filas: r.movimientos.map(x => [movimientos[x.tipo] || x.tipo, x.cantidad]) },
        { nombre: 'Stock critico', columnas: ['Código', 'Artículo', 'Unidad', 'Disponible', 'Mínimo'], numericas: [3, 4], filas: r.stock_critico.map(x => [x.codigo_interno, x.nombre, x.unidad_medida, x.disponible, x.minimo]) },
        { nombre: 'Vencimientos', columnas: ['Proveedor', 'Folio', 'Vencimiento', 'Saldo (CLP)'], numericas: [3], monetarias: [3], filas: r.vencimientos.map(x => [x.razon_social, x.folio, fecha(x.fecha_vencimiento), x.saldo]) },
        { nombre: 'Por cobrar', columnas: ['Cliente','Folio','Vencimiento','Saldo (CLP)'], numericas: [3], monetarias: [3], filas: (r.cobros_pendientes || []).map(x=>[x.razon_social,x.folio,fecha(x.fecha_vencimiento),x.saldo]) },
        { nombre: 'Resultado obras', columnas: ['Obra','Cliente','Folio','Venta neta (CLP)','NC netas (CLP)','Costo materiales (CLP)','Resultado parcial (CLP)'], numericas: [3,4,5,6], monetarias: [3,4,5,6], filas: (r.resultados_obras || []).map(x=>[x.nombre_obra ? `${x.nombre_obra} (Obra #${x.id_obra})` : `Obra #${x.id_obra}`,x.razon_social,x.folio,x.venta_neta,x.notas_credito_netas,x.costo_materiales_neto,x.resultado_comercial_parcial]) },
        { nombre: 'Materiales', columnas: ['Código', 'Artículo', 'Tipo', 'Cantidad neta', 'Unidad', 'Registros incluidos'], numericas: [3, 5], filas: r.materiales.registros.map(x => [x.codigo_interno, x.nombre, movimientos[x.tipo] || x.tipo, x.cantidad, x.unidad_medida, x.registros]) },
    ];
}

function grafico(titulo, filas, moneda = false) {
    const maximo = Math.max(1, ...filas.map(f => Math.abs(Number(f[1]) || 0)));
    return `<h2>${escapar(titulo)}</h2><div class="barras">${filas.map(([k, v]) => `<div class="barra-fila"><p><span>${escapar(k)}</span><b>${escapar(moneda ? pesos(v) : decimal(v))}</b></p>
        <div class="pista"><div class="barra${Number(v) < 0 ? ' negativa' : ''}" style="width:${Math.abs(Number(v) || 0) / maximo * 100}%"></div></div></div>`).join('')}</div>`;
}

function htmlResumen(r) {
    const secciones = seccionesResumen(r);
    const mesValido = /^\d{4}-(0[1-9]|1[0-2])$/.test(r.mes);
    const periodo = mesValido ? new Date(`${r.mes}-01T12:00:00Z`).toLocaleDateString('es-CL', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : r.mes;
    return pagina('Resumen de gestión', 'Actividad mensual y situación actual', `
        <div class="datos">
            <div><b>Período del resumen</b><span>${escapar(periodo ? periodo.charAt(0).toUpperCase() + periodo.slice(1) : periodo)}</span></div>
            <div><b>Datos actualizados al</b><span>${escapar(fechaHora(r.actualizado_en))}</span></div>
        </div>
        <p class="aviso">Actividad, stock y estados de obras: copia guardada. Finanzas guardadas; facturado incluye IVA y no descuenta NC. Por vencer: facturas de proveedores con deuda que vencen hoy o en los proximos siete dias.</p>
        <div class="indicadores">${tabla(secciones[0].nombre, secciones[0].columnas, secciones[0].filas.map(f => [f[0], f[1] == null ? 'Pendiente' : f[0].includes('(CLP)') ? pesos(f[1]) : decimal(f[1]), f[2].replace(/; al refrescar|; copia guardada|; hasta el refresco/g, '')]))}</div>
        ${grafico('Compras recibidas · últimos seis meses · CLP sin IVA', r.compras_por_mes.map(x => [x.mes, x.total]), true)}
        ${grafico('Presupuestos por estado', r.presupuestos.map(x => [x.estado, x.cantidad]))}
        ${secciones.slice(1).map(s => tabla(s.nombre, s.columnas, s.filas, s.numericas, s.monetarias)).join('')}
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
function fechaExcel(valor, instante=false) {
    if(!valor) return null;
    let partes;
    if(instante) {
        const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(valor)).map(x=>[x.type,x.value]));
        partes=[p.year,p.month,p.day];
    } else partes=valor instanceof Date ? [valor.getFullYear(),valor.getMonth()+1,valor.getDate()] : String(valor).slice(0,10).split('-');
    const d=new Date(Date.UTC(Number(partes[0]),Number(partes[1])-1,Number(partes[2])));
    return Number.isFinite(d.getTime())?d:null;
}
function crearExcelTablas(titulo,tablas,contexto={}) {
    const XLSX=require('xlsx'),libro=XLSX.utils.book_new();
    if(tablas.reduce((n,t)=>n+t.registros.length,0)>10000) throw new ErrorHttp(413,'El Excel supera 10.000 filas. Acota los filtros');
    // Presenta solo filtros aplicados, con etiquetas comprensibles y sin parametros de paginacion.
    const etiquetas={q:'Búsqueda',activo:'Estado de artículos',critico:'Solo stock crítico',desde:'Desde',hasta:'Hasta',estado:'Estado de cobranza',id_categoria:'Categoría',id_cliente:'Cliente'};
    const estados={pendientes:'Con saldo pendiente',vencidas:'Vencidas con saldo',pagadas:'Sin deuda'};
    const detalles=Object.entries(contexto).filter(([k,v])=>v!=null && String(v).trim()!=='' && v!=='todos' && !['pagina','limite'].includes(k)).map(([k,v])=>{
        let valor=String(v);
        if(k==='activo') valor=valor==='true'?'Activos':'Inactivos';
        if(k==='critico') valor='Sí';
        if(k==='estado') valor=estados[valor] || valor;
        if(k==='id_categoria') valor=tablas[0].registros[0]?.nombre_categoria || 'Categoría seleccionada';
        if(k==='id_cliente') valor=tablas[0].registros[0]?.razon_social || 'Cliente seleccionado';
        return [etiquetas[k] || k,valor];
    });
    const meta=[['Archivo',titulo],['Generado',fechaHora(new Date())],...detalles];
    for(const t of tablas) {
        const filas=t.registros.map(r=>t.columnas.map(([,campo,tipo])=>{
            const v=typeof campo==='function'?campo(r):r[campo];
            if(v==null || v==='') return null;
            return ['n','q','decimal','clp'].includes(tipo)?numeroExcel(v):tipo==='fecha'?fechaExcel(v):tipo==='instante'?fechaExcel(v,true):String(v);
        }));
        const hoja=XLSX.utils.aoa_to_sheet([t.columnas.map(c=>c[0]),...filas],{cellDates:true});
        t.columnas.forEach(([, ,tipo],col)=>{
            for(let fila=1;fila<=filas.length;fila++) {
                const celda=hoja[XLSX.utils.encode_cell({r:fila,c:col})];if(!celda)continue;
                if(celda.t==='d')celda.z='dd-mm-yyyy';
                // Muestra solo los decimales significativos, sin alterar el valor numerico.
                else if(celda.t==='n') {
                    const maximo=tipo==='decimal'?4:tipo==='q'?3:0;
                    const decimales=celda.v.toFixed(maximo).replace(/0+$/,'').split('.')[1]?.length || 0;
                    const formato='#,##0'+(decimales?'.'+'0'.repeat(decimales):'');
                    celda.z=maximo?`${formato};-${formato};0`:tipo==='clp'?'#,##0':'0';
                }
            }
        });
        hoja['!cols']=t.columnas.map((c,i)=>({wch:Math.min(55,Math.max(14,c[0].length+2,...filas.map(f=>String(f[i]??'').length+2)))}));
        hoja['!autofilter']={ref:hoja['!ref']};
        XLSX.utils.book_append_sheet(libro,hoja,t.nombre);
    }
    const informacion=XLSX.utils.aoa_to_sheet(meta);
    informacion['!cols']=[{wch:25},{wch:90}];
    XLSX.utils.book_append_sheet(libro,informacion,'Información');
    return XLSX.write(libro,{type:'buffer',bookType:'xlsx',compression:true,cellDates:true});
}
const columnasDeuda=[['Proveedor','razon_social'],['RUT proveedor','rut_proveedor'],['Folio','folio'],['Vencimiento','fecha_vencimiento','fecha'],['Total (CLP)','total','clp'],['Abonos (CLP)','total_pagado','clp'],['NC (CLP)','total_notas_credito','clp'],['Saldo (CLP)','saldo_pendiente','clp'],['Estado',r=>r.vencida?'Vencida':'Sin vencer']];
function crearExcelExistencias(datos,filtros={}) {
    return crearExcelTablas('Existencias de articulos',[{nombre:'Existencias',registros:datos.registros,columnas:[
        ['Codigo interno','codigo_interno'],['Codigo de barras','codigo_barras'],['Articulo','nombre'],['Categoria','nombre_categoria'],['Unidad','unidad_medida'],['Ubicacion','ubicacion_bodega'],['Bodega o sector','bodega_sector'],
        ['Actual','stock_actual','q'],['Comprometido','stock_comprometido','q'],['Disponible','stock_disponible','q'],['Minimo','stock_minimo','q'],['Critico',r=>r.stock_critico?'Si':'No'],['Estado',r=>r.activo?'Activo':'Inactivo'],
        ['PMP neto (CLP)','precio_pmp','decimal'],['Ultimo costo compra neto (CLP)','ultimo_costo_compra','decimal'],['Precio lista con IVA (CLP)','precio_lista','clp']]}],filtros);
}
function crearExcelCardex(datos,filtros={}) {
    // Las reversas ya guardan su efecto con signo; las asignaciones no cambian el stock actual.
    const variacion=r=>r.tipo_movimiento==='USO_INTERNO' || (r.tipo_movimiento==='REVERSA' && r.tipo_movimiento_original==='USO_INTERNO')
        ? 0 : ['EGRESO','MERMA','DEVOLUCION_PROVEEDOR'].includes(r.tipo_movimiento)?-Number(r.cantidad):Number(r.cantidad);
    return crearExcelTablas('Cardex del articulo',[{nombre:'Movimientos',registros:datos.registros,columnas:[
        ['Movimiento','id_movimiento'],['Fecha Santiago','fecha_hora','instante'],['Hora Santiago',r=>new Date(r.fecha_hora).toLocaleTimeString('es-CL',{timeZone:'America/Santiago',hour12:false})],
        ['Codigo interno',()=>datos.articulo.codigo_interno],['Articulo',()=>datos.articulo.nombre],['Tipo',r=>movimientos[r.tipo_movimiento]||r.tipo_movimiento],['Cantidad','cantidad','q'],['Variación de stock',variacion,'q'],['Unidad',()=>datos.articulo.unidad_medida],['Costo unitario neto (CLP)','costo_unitario','decimal'],['Precio venta con IVA (CLP)','precio_lista_vigente','clp'],
        ['Responsable',r=>`${r.nombres || ''} ${r.apellidos || ''}`.trim()],['Receptor',r=>`${r.receptor_nombres || ''} ${r.receptor_apellidos || ''}`.trim()],['Obra','id_obra'],['Movimiento origen',r=>r.id_movimiento_revertido || r.id_movimiento_origen],['Justificacion','justificacion']]}],{...filtros,Regla:'Variación de stock afecta al stock actual: ingresos suman, salidas restan y ajustes conservan su signo. Las reversas aplican el efecto contrario al original. Uso interno y su reversa valen cero porque solo cambian lo comprometido. Stock inicial del período + suma de variaciones = stock final del período; no representa el disponible en bodega.'});
}
function crearExcelDeudas(datos,filtros={}) {
    return crearExcelTablas('Facturas de proveedores por pagar',[{nombre:'Por pagar',registros:datos.registros,columnas:columnasDeuda}],filtros);
}
function crearExcelClientes(datos,filtros={}) {
    return crearExcelTablas('Documentos y cobranza de clientes',[{nombre:'Cobranza',registros:datos.registros,columnas:[
        ['Tipo',r=>tipos[r.tipo_documento]],['Folio','folio'],['Cliente','razon_social'],['RUT cliente','rut_cliente'],['Obra','id_obra'],['Nombre obra','nombre_obra'],['Emision','fecha_emision','fecha'],['Vencimiento','fecha_vencimiento','fecha'],
        ['Total con IVA (CLP)','total','clp'],['NC con IVA (CLP)','total_notas_credito','clp'],['Cobrado (CLP)','total_pagado','clp'],['Saldo (CLP)','saldo_pendiente','clp'],['Estado',r=>r.tipo_documento!=='factura'?'Rebaja por NC':Number(r.saldo_pendiente)<=0?'Sin deuda':r.vencida?'Vencida':'Pendiente']]}],{...filtros,Regla:'Las NC son rebajas, no ventas ni cobros. El saldo solo corresponde a facturas; no sumar totales de factura y NC como ventas.'});
}
function crearExcel(r) {
    const resultado={nombre:'Resultado obras',registros:r.resultados_obras || [],columnas:[['Obra',x=>x.nombre_obra ? `${x.nombre_obra} (Obra #${x.id_obra})` : `Obra #${x.id_obra}`],['Cliente','razon_social'],['Folio','folio'],['Venta neta (CLP)','venta_neta','clp'],['NC netas (CLP)','notas_credito_netas','clp'],['Costo materiales (CLP)','costo_materiales_neto','clp'],['Resultado parcial (CLP)','resultado_comercial_parcial','clp']]};
    const porPagar={nombre:'Por pagar',registros:r.por_pagar || r.vencimientos.map(d=>({...d,saldo_pendiente:d.saldo})),columnas:columnasDeuda.filter(c=>c[1]!=='rut_proveedor')};
    const porCobrar={nombre:'Por cobrar',registros:r.cobros_pendientes || [],columnas:[['Cliente','razon_social'],['Folio','folio'],['Vencimiento','fecha_vencimiento','fecha'],['Total (CLP)','total','clp'],['Cobrado (CLP)','pagado','clp'],['NC (CLP)','total_notas_credito','clp'],['Saldo (CLP)','saldo','clp']]};
    const materiales={nombre:'Movimientos',registros:r.materiales.registros,columnas:[['Codigo','codigo_interno'],['Articulo','nombre'],['Tipo',x=>movimientos[x.tipo] || x.tipo],['Cantidad neta','cantidad','q'],['Unidad','unidad_medida'],['Registros incluidos','registros','n']]};
    const stock={nombre:'Stock critico',registros:r.stock_critico,columnas:[['Codigo','codigo_interno'],['Articulo','nombre'],['Unidad','unidad_medida'],['Disponible','disponible','q'],['Minimo','minimo','q']]};
    const indicadores={nombre:'Indicadores',registros:seccionesResumen(r)[0].filas.map(f=>({nombre:f[0],valor:f[1],alcance:f[2]})),columnas:[['Indicador','nombre'],['Valor','valor','q'],['Alcance','alcance']]};
    return crearExcelTablas('Resumen para analisis',[resultado,porCobrar,porPagar,materiales,stock,indicadores],{Mes:r.mes,'Copia guardada':fechaHora(r.actualizado_en),'Actividad mensual':'Resultado por obra y movimientos corresponden al mes seleccionado.','Cuentas y stock':'Situacion global al refresco, no limitada al mes seleccionado.',Regla:'Datos materializados: no son en vivo. Resultado parcial neto, sin mano de obra, transporte u otros gastos. NC de obras hasta el refresco, incluso de meses posteriores.'});
}

let pdfEnCurso = 0;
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
        hoja.on('request', solicitud => { solicitud.abort().catch(() => {}); });
        await hoja.setContent(html, { waitUntil: 'load', timeout: 15000 });
        return Buffer.from(await hoja.pdf({ format: 'A4', printBackground: true, timeout: 30000,
            preferCSSPageSize: true,
            margin: { top: '16mm', bottom: '19mm', left: '14mm', right: '14mm' },
            displayHeaderFooter: true, headerTemplate: '<span></span>',
            footerTemplate: '<div style="font-size:9px;width:100%;text-align:center;color:#526477">SIGEF · Página <span class="pageNumber"></span> de <span class="totalPages"></span></div>',
        }));
    } finally {
        try { if (navegador) await navegador.close(); } finally { pdfEnCurso--; }
    }
}

function htmlFacturaCliente(d) {
    const nota=d.tipo_documento==='nota_credito';
    return pagina(nota?'Nota de crédito de cliente':'Factura de cliente',`Folio ${d.folio}`,`
        <div class="datos">${[['Cliente',d.razon_social],['RUT',d.rut_cliente],['Obra',d.nombre_obra],['Emisión',fecha(d.fecha_emision)],
            ...(nota ? [['Factura de referencia',d.folio_referencia]] : [['Vencimiento',fecha(d.fecha_vencimiento)]])]
            .map(([k,v])=>`<div><b>${escapar(k)}</b><span>${escapar(v)}</span></div>`).join('')}</div>
        ${nota?'':tabla('Servicios y materiales · valores netos',
            ['Concepto','Tipo','Cantidad','Unidad','Precio neto unitario (CLP)','Subtotal neto (CLP)'],d.detalles.map(l=>[l.descripcion,l.tipo,l.cantidad,l.unidad_medida,l.precio_neto_unitario,l.subtotal]),[2,4,5],[4,5])}
        ${totalesPdf('Totales del documento',nota?[['Neto de rebaja',d.total_neto],[`IVA (${Number(d.tasa_iva ?? 19)} %)`,d.iva],['Total a rebajar',d.total]]:
            [['Subtotal neto',d.subtotal],...(Number(d.importe_descuento_general)>0 ? [[`Descuento (${decimal(d.descuento_general)} %)`,d.importe_descuento_general]] : []),['Total neto',d.total_neto],[`IVA (${Number(d.tasa_iva ?? 19)} %)`,d.iva],['Total',d.total]])}
        ${nota ? '' : totalesPdf('Estado de cobranza', [...(Number(d.total_notas_credito)>0 ? [['Notas de crédito aplicadas',d.total_notas_credito]] : []),['Abonos registrados',d.total_pagado],['Saldo pendiente',d.saldo_pendiente]])}
        ${observacionesPdf(d.observaciones,nota)}
        <p class="aviso">Registro interno de SIGEF. No reemplaza un documento tributario emitido ante el SII.</p>`);
}
function htmlBodega(d) {
    return pagina('Informe de bodega', 'Existencias actuales y movimientos del período', `
        <div class="informe-bodega">
        <div class="datos">
            <div><b>Período de movimientos</b><span>Del ${escapar(fecha(d.desde))} al ${escapar(fecha(d.hasta))}</span></div>
            <div><b>Fecha de generación</b><span>${escapar(fechaHora(d.generado_en))}</span></div>
            <div><b>Filtro de artículos</b><span>${escapar(d.q || 'Todos los artículos')}</span></div>
        </div>
        <div class="indicadores-bodega"><div><b>${escapar(d.indicadores.activos)}</b><span>Artículos activos</span></div>
            <div><b>${escapar(d.indicadores.criticos)}</b><span>Con stock crítico</span></div>
            <div><b>${escapar(d.indicadores.comprometidos)}</b><span>Con material comprometido</span></div></div>
        <p class="aviso">Las existencias son actuales, no el stock al cierre del período. Solo se muestran artículos activos en existencias; los movimientos incluyen también inactivos que coincidan con la búsqueda.</p>
        ${tabla('Existencias actuales — críticos primero', ['Código / artículo','Ubicación','Unidad','Actual','Comprometido','Disponible','Mínimo','Estado'],
            d.existencias.map(a=>[`${a.codigo_interno} — ${a.nombre}`,`${a.bodega_sector} / ${a.ubicacion_bodega}`,a.unidad_medida,a.stock_actual,a.stock_comprometido,a.disponible,a.stock_minimo,a.critico?'Crítico':'Normal']),[3,4,5,6])}
        <p class="aviso">Cantidades por artículo y tipo, sin sumar unidades diferentes. Las reversas registradas en el período descuentan del tipo original; el neto puede ser negativo si corrige otro período. AJUSTE conserva su signo. Uso interno es asignación al técnico; no se suma al egreso como consumo.</p>
        ${tabla('Movimientos netos del período', ['Código / artículo','Tipo','Unidad','Cantidad neta','Registros','Reversas incluidas'],
            d.movimientos.map(m=>[`${m.codigo_interno} — ${m.nombre}`,movimientos[m.tipo] || m.tipo,m.unidad_medida,m.cantidad,m.registros,m.reversas]),[3,4,5])}</div>`, true);
}
module.exports = { crearExcelExistencias, crearExcelCardex, crearExcelDeudas, crearExcelClientes, htmlBodega, htmlDocumento, htmlFacturaCliente, htmlResumen, crearExcel, generarPdf };
