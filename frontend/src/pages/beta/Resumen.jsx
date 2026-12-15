import { nombreUnidad } from '../../utils/movimientos';
import { cantidadVisible } from '../../utils/movimientos';
/*
 * Resumen de gestión: presenta indicadores, tablas y gráficos del período seleccionado.
 * Consulta resúmenes guardados en la base de datos. El botón de actualización solicita refrescarlos y respeta la espera impuesta por el backend.
 */

import { pesos } from '../../utils/importes';
import Paginacion from '../../components/Paginacion';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import useRegistro from '../../hooks/useRegistro';
import GraficoBarras from '../../components/GraficoBarras';
import { nombresMovimiento } from '../../utils/movimientos';
import { api, descargar } from '../../api/cliente';
import '../alpha/alpha.css';
import './resumen.css';
import { useAuth } from '../../context/AuthContext';
import { ROLES } from '../../roles';

function clp(valor) {
    return `${pesos(valor)} CLP`;
}

const unidadesLegibles = { UN: 'Unidad', M: 'Metro', M2: 'Metro cuadrado', M3: 'Metro cúbico', KG: 'Kilogramo', L: 'Litro' };

function BotonActualizar({ datos, cargando, actualizando, actualizar }) {
    const [hasta] = useState(() => Date.now() + (datos?.espera_segundos ?? 0) * 1000);
    const [reloj, setReloj] = useState(() => Date.now());
    useEffect(() => {
        if (hasta <= Date.now()) return;
        const temporizador = setInterval(() => {
            const ahora = Date.now();
            setReloj(ahora);
            if (ahora >= hasta) clearInterval(temporizador);
        }, 1000);
        return () => clearInterval(temporizador);
    }, [hasta]);
    const espera = Math.max(0, Math.ceil((hasta - reloj) / 1000));
    return <button type="button" disabled={!datos || cargando || actualizando || espera > 0} onClick={actualizar}>
        {actualizando ? 'Actualizando...' : espera > 0 ? `Actualizar (${Math.floor(espera / 60)}:${String(espera % 60).padStart(2, '0')})` : 'Actualizar'}
    </button>;
}

function Indicador({ titulo, valor, detalle, alerta = false }) {
    return <article className={`resumen-indicador${alerta ? ' resumen-aviso' : ''}`}>
        <h3>{titulo}</h3><p className="resumen-valor">{valor}</p>
        <details className="resumen-indicador-ayuda"><summary>Qué incluye</summary><p>{detalle}</p></details>
    </article>;
}

export default function Resumen() {
    const { usuario } = useAuth();
    const [mes, setMes] = useState(() => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Santiago' }).format(new Date()).slice(0, 7));
    const [entrada, setEntrada] = useState(mes);
    const [pagina, setPagina] = useState(1);
    const [exportando, setExportando] = useState('');
    const [errorExportacion, setErrorExportacion] = useState('');
    const [actualizando, setActualizando] = useState(false);
    const [mensajeActualizacion, setMensajeActualizacion] = useState('');
    const { datos, error, cargando, recargar } = useRegistro(`/api/resumen?${new URLSearchParams({ mes, pagina })}`);
    const indicadores = datos?.indicadores;
    async function actualizar() {
        setActualizando(true);
        setMensajeActualizacion('');
        try {
            const resultado = await api('/api/resumen/actualizar', { method: 'POST' });
            setMensajeActualizacion(resultado.actualizado ? 'Resumen actualizado' : 'El resumen se actualizó hace menos de cinco minutos. Se muestran los datos guardados.');
            recargar();
        } catch (errorOperacion) {
            setMensajeActualizacion(errorOperacion.message);
        }
        finally {
            setActualizando(false);
        }
    }
    async function exportar(formato) {
        setExportando(formato);
        setErrorExportacion('');
        try {
            await descargar(`/api/resumen/exportar/${formato}?${new URLSearchParams({ mes })}`, `resumen-${mes}.${formato}`);
        }
        catch (errorOperacion) {
            setErrorExportacion(errorOperacion.message);
        }
        finally {
            setExportando('');
        }
    }
    return <section className="alpha resumen">
        <header className="encabezado-pagina"><h1>Resumen de gestión</h1>
            <nav aria-label="Exportar resumen">
                <button type="button" disabled={!datos || Boolean(exportando)} onClick={() => exportar('pdf')}><i className="bi bi-file-earmark-pdf" aria-hidden="true" /> {exportando === 'pdf' ? 'Generando PDF…' : 'Descargar PDF'}</button>
                <button type="button" disabled={!datos || Boolean(exportando)} onClick={() => exportar('xlsx')}><i className="bi bi-file-earmark-excel" aria-hidden="true" /> {exportando === 'xlsx' ? 'Generando Excel…' : 'Descargar Excel'}</button>
            </nav>
        </header>
        <p>Actividad mensual, cuentas pendientes y seguimiento de obras.</p>
        <form className="alpha-filtros" onSubmit={evento => {
            evento.preventDefault();
            setMes(entrada);
            setPagina(1);
            if (entrada === mes) recargar();
        }}>
            <label>Mes de actividad<input type="month" required value={entrada} onChange={evento => setEntrada(evento.target.value)} /></label>
            <button type="submit">Consultar</button>
            <BotonActualizar key={`${datos?.actualizado_en}-${datos?.espera_segundos}`} datos={datos}
                cargando={cargando} actualizando={actualizando} actualizar={actualizar} />
        </form>
        {mensajeActualizacion && <p role="status">{mensajeActualizacion}</p>}
        {errorExportacion && <p role="alert">No se pudo exportar el resumen: {errorExportacion}</p>}
        {error && <p role="alert">No se pudo cargar el resumen: {error.message} <button onClick={recargar}>Reintentar</button></p>}
        {cargando && <p role="status">Cargando resumen…</p>}
        {datos && <>
            <div className="resumen-actualizacion"><span>Mes consultado: <strong>{datos.mes}</strong></span>
                <span>Última actualización: <strong>{new Date(datos.actualizado_en).toLocaleString('es-CL', { timeZone: 'America/Santiago' })}</strong></span>
            </div>
            <details><summary>Sobre los datos y las descargas</summary>
                <p>Se muestra una copia guardada. Consultar selecciona el mes; Actualizar renueva los datos, con cinco minutos entre actualizaciones. No se actualizan automáticamente.</p>
                <p>El Excel incluye resultado por obra, cuentas por cobrar y pagar, movimientos y stock crítico. Incluye todos los registros que correspondan a cada sección, no solo las filas visibles, con un límite de 10.000 filas.</p>
            </details>
            <nav aria-label="Secciones del resumen" className="resumen-secciones">
                <a href="#resumen-actividad">Actividad mensual</a><a href="#resumen-resultado">Resultado parcial</a><a href="#resumen-situacion">Situación actual</a><a href="#resumen-cobranza">Cobranza</a><a href="#resumen-graficos">Gráficos</a><a href="#resumen-bodega">Bodega y pagos</a>
            </nav>
            <h2 id="resumen-actividad">Actividad del mes</h2>
            <p className="resumen-subtitulo">Operaciones correspondientes a {datos.mes}.</p>
            <div className="resumen-tarjetas">
                <Indicador titulo="Compras recibidas" valor={clp(indicadores.compras_mes)} detalle="Costo neto de ingresos con documento de proveedor, corregido por reversas. Sin IVA." />
                <Indicador titulo="Presupuestos aprobados" valor={indicadores.presupuestos_aprobados} detalle="Presupuestos emitidos en el mes que actualmente están aprobados." />
                <Indicador titulo="Presupuestos pendientes" valor={indicadores.presupuestos_pendientes} detalle="Presupuestos emitidos en el mes que actualmente siguen pendientes." />
                <Indicador titulo="Servicios realizados" valor={indicadores.servicios_realizados} detalle="Obras finalizadas con fecha de cierre en el mes." />
                <Indicador titulo="Facturado a clientes" valor={clp(indicadores.ventas_mes)} detalle="Facturas emitidas en el mes, con IVA. No descuenta notas de crédito ni representa dinero cobrado. Al actualizar." />
                <Indicador titulo="NC de clientes del mes" valor={clp(indicadores.notas_credito_clientes_mes)} detalle="Rebajas con IVA emitidas en el mes, aunque correspondan a facturas de otro mes. Al actualizar." />
                <Indicador titulo="Cobros recibidos" valor={clp(indicadores.cobros_mes)} detalle="Abonos de clientes con fecha de pago en el mes, aunque la factura sea anterior. Al actualizar." />
            </div>
            <h2 id="resumen-resultado">Resultado parcial de obras facturadas en el mes</h2>
            <p className="resumen-limite">Valores netos, sin mano de obra, transporte ni otros gastos. <strong>No representa la utilidad final.</strong></p>
            <details><summary>Cómo se calcula el resultado</summary><p>Venta neta menos notas de crédito netas y costo histórico de materiales. Incluye todas las NC asociadas hasta la última actualización, aunque sean posteriores al mes consultado. Los pagos afectan la cobranza, no este resultado.</p></details>
            <div className="resumen-tarjetas">
                <Indicador titulo="Venta neta facturada" valor={clp(indicadores.venta_neta_obras_mes)} detalle="Obras cuya factura fue emitida en el mes seleccionado." />
                <Indicador titulo="NC netas de esas facturas" valor={clp(indicadores.nc_netas_obras_mes)} detalle="Todas sus notas de crédito registradas hasta el refresco." />
                <Indicador titulo="Costo neto de materiales" valor={clp(indicadores.costo_materiales_obras_mes)} detalle="Costos históricos de egresos, descontando reversas." />
                <Indicador titulo="Resultado comercial parcial" valor={clp(indicadores.resultado_parcial_obras_mes)} alerta={Number(indicadores.resultado_parcial_obras_mes)<0} detalle="Venta neta menos NC netas y costo de materiales. Independiente de los pagos." />
                <Indicador titulo="Obras con resultado negativo" valor={indicadores.obras_resultado_negativo_mes} alerta={indicadores.obras_resultado_negativo_mes>0} detalle="La venta neta tras NC no cubre sus materiales." />
            </div>
            <p>Hasta 10 obras, mostrando primero las de menor resultado. La exportación incluye todas dentro del límite del informe.</p>
            <div className="alpha-tabla"><table><thead><tr><th>Obra</th><th>Cliente</th><th>Factura</th><th>Venta neta (CLP)</th><th>NC netas (CLP)</th><th>Costo materiales (CLP)</th><th>Resultado parcial (CLP)</th></tr></thead>
                <tbody>{(datos.resultados_obras || []).map(obraDisponible=><tr key={obraDisponible.id_documento}><td><Link className="boton" to={`/obras/${obraDisponible.id_obra}`}>{obraDisponible.nombre_obra || `Obra #${obraDisponible.id_obra}`}</Link>{obraDisponible.nombre_obra && <p>Obra #{obraDisponible.id_obra}</p>}</td><td>{obraDisponible.razon_social}</td>
                    <td><Link className="boton" to={`/facturas-clientes/${obraDisponible.id_documento}`}>{obraDisponible.folio}</Link></td><td>{pesos(obraDisponible.venta_neta)}</td><td>{pesos(obraDisponible.notas_credito_netas)}</td><td>{pesos(obraDisponible.costo_materiales_neto)}</td><td><strong>{pesos(obraDisponible.resultado_comercial_parcial)}</strong></td></tr>)}</tbody></table></div>
            {!datos.resultados_obras?.length && <p>No hay obras facturadas en el mes seleccionado.</p>}
            <h2 id="resumen-situacion">Situación actual</h2>
            <p className="resumen-subtitulo">Saldos y estados a la última actualización, sin limitarse al mes seleccionado.</p>
            <div className="resumen-tarjetas">
                <Indicador titulo="Cuentas por pagar" valor={clp(indicadores.cuentas_por_pagar)} detalle="Saldo de facturas de proveedores menos abonos y notas de crédito; excluye boletas. Al actualizar." />
                <Indicador titulo="Cuentas por cobrar" valor={clp(indicadores.cuentas_por_cobrar)} detalle="Saldo positivo de facturas de clientes, descontando abonos y NC. Al actualizar." />
                <Indicador titulo="Facturas de clientes vencidas" valor={indicadores.facturas_clientes_vencidas} alerta={indicadores.facturas_clientes_vencidas > 0} detalle="Facturas por cobrar con vencimiento anterior a hoy; al actualizar." />
                <Indicador titulo="Obras finalizadas facturadas" valor={indicadores.obras_facturadas} detalle="Obras finalizadas que ya tienen factura de cliente; todos los meses, al actualizar." />
                <Indicador titulo="Obras finalizadas sin facturar" valor={indicadores.obras_sin_facturar} alerta={indicadores.obras_sin_facturar > 0} detalle="Obras finalizadas sin factura de cliente; todos los meses, al actualizar." />
                <Indicador titulo="Proveedores: por vencer" valor={indicadores.facturas_por_vencer} alerta={indicadores.facturas_por_vencer > 0} detalle="Facturas de proveedores con deuda que vencen hoy o en los próximos siete días. Al actualizar." />
                <Indicador titulo="Proveedores: vencidas" valor={indicadores.facturas_vencidas} alerta={indicadores.facturas_vencidas > 0} detalle="Facturas de proveedores por pagar: vencimiento anterior a hoy. Al actualizar." />
                <Indicador titulo="Stock crítico" valor={indicadores.stock_critico} alerta={indicadores.stock_critico > 0} detalle="Artículos activos con disponible igual o inferior al mínimo." />
                <Indicador titulo="Obras en proceso" valor={indicadores.obras_en_proceso} detalle="Obras que actualmente están En proceso." />
            </div>

            <nav aria-label="Gestión financiera"><Link className="boton" to="/compras/facturas-por-pagar">Facturas por pagar</Link><Link className="boton" to="/facturas-clientes">Facturas de clientes</Link>{usuario.rol === ROLES.ADMIN && <Link className="boton" to="/obras">Revisar obras</Link>}</nav>
            <h2 id="resumen-cobranza">Facturas de clientes por cobrar</h2><p>Las primeras 10 facturas pendientes, ordenadas por vencimiento.</p>
            <div className="alpha-tabla"><table><thead><tr><th>Cliente</th><th>Folio</th><th>Vencimiento</th><th>Saldo (CLP)</th><th>Acciones</th></tr></thead>
                <tbody>{(datos.cobros_pendientes || []).map(documentoGuardado=><tr key={documentoGuardado.id_documento}><td>{documentoGuardado.razon_social}</td><td>{documentoGuardado.folio}</td><td>{String(documentoGuardado.fecha_vencimiento).slice(0,10)}</td><td>{clp(documentoGuardado.saldo)}</td>
                    <td><Link className="boton" to={`/facturas-clientes/${documentoGuardado.id_documento}/pagos`}>Registrar cobro</Link>{' '}<Link className="boton" to={`/facturas-clientes/${documentoGuardado.id_documento}`}>Ver factura</Link></td></tr>)}</tbody></table></div>
            {!datos.cobros_pendientes?.length && <p>No hay facturas de clientes con saldo pendiente.</p>}
            <h2 id="resumen-graficos">Actividad en gráficos</h2>
            <div className="resumen-graficos">
                <GraficoBarras titulo="Compras recibidas: últimos seis meses del período" datos={datos.compras_por_mes} etiqueta={datosRegistro => datosRegistro.mes} valor={datosRegistro => datosRegistro.total} formato={clp} formatoEje={pesos} />
                <GraficoBarras titulo="Presupuestos emitidos en el mes, por estado actual" datos={datos.presupuestos} etiqueta={datosRegistro => datosRegistro.estado} valor={datosRegistro => datosRegistro.cantidad} />
                <GraficoBarras titulo="Movimientos registrados en el mes" datos={datos.movimientos} etiqueta={datosRegistro => nombresMovimiento[datosRegistro.tipo] || datosRegistro.tipo} valor={datosRegistro => datosRegistro.cantidad} />
                <GraficoBarras titulo="Obras por estado actual" datos={datos.obras} etiqueta={datosRegistro => datosRegistro.estado} valor={datosRegistro => datosRegistro.cantidad} />
            </div>
            <h2 id="resumen-bodega">Artículos en stock crítico</h2>
            <p>Hasta 10 artículos con mayor diferencia bajo el mínimo.</p>
            <div className="alpha-tabla"><table><thead><tr><th>Código</th><th>Artículo</th><th>Disponible</th><th>Mínimo</th><th>Unidad</th></tr></thead>
                <tbody>{datos.stock_critico.map(articuloCatalogo => <tr key={articuloCatalogo.id_articulo}><td>{articuloCatalogo.codigo_interno}</td><td>{articuloCatalogo.nombre}</td><td>{cantidadVisible(articuloCatalogo.disponible)}</td><td>{cantidadVisible(articuloCatalogo.minimo)}</td><td>{unidadesLegibles[articuloCatalogo.unidad_medida] || articuloCatalogo.unidad_medida}</td></tr>)}</tbody></table></div>
            {!datos.stock_critico.length && <p>No hay artículos en stock crítico.</p>}
            <h2>Proveedores: próximos vencimientos por pagar</h2>
            <p>Hasta 10 facturas de proveedores por pagar que vencen hoy o en los próximos siete días. La lista completa incluye también las vencidas.</p>
            <div className="alpha-tabla"><table><thead><tr><th>Proveedor</th><th>Folio</th><th>Vencimiento</th><th>Saldo</th><th>Acciones</th></tr></thead>
                <tbody>{datos.vencimientos.map(documentoGuardado => <tr key={documentoGuardado.id_documento}><td>{documentoGuardado.razon_social}</td><td>{documentoGuardado.folio}</td><td>{String(documentoGuardado.fecha_vencimiento).slice(0, 10)}</td><td>{clp(documentoGuardado.saldo)}</td>
                    <td><Link className="boton" to={`/compras/proveedores/${documentoGuardado.id_proveedor}/documentos/${documentoGuardado.id_documento}/pagos`}>Ver pagos</Link></td></tr>)}</tbody></table></div>
            {!datos.vencimientos.length && <p>No hay facturas próximas a vencer con saldo pendiente.</p>}
            <h2>Movimientos de materiales del mes</h2>
            <details><summary>Cómo interpretar las cantidades</summary><p>Las cantidades se separan por artículo y tipo. Las reversas corrigen el tipo original y pueden producir un neto negativo si revierten otro mes. Uso interno representa asignación, no consumo definitivo.</p></details>
            <div className="alpha-tabla"><table><thead><tr><th>Artículo</th><th>Tipo</th><th>Cantidad neta</th><th>Unidad</th><th>Registros incluidos</th></tr></thead>
                <tbody>{datos.materiales.registros.map(material => <tr key={`${material.id_articulo}-${material.tipo}`}><td>{material.codigo_interno} — {material.nombre}</td><td>{nombresMovimiento[material.tipo] || material.tipo}</td><td>{cantidadVisible(material.cantidad)}</td><td>{nombreUnidad(material.unidad_medida)}</td><td>{material.registros}</td></tr>)}</tbody></table></div>
            {!datos.materiales.total && <p>No hay movimientos en el mes consultado.</p>}
            <Paginacion pagina={pagina} limite={datos.materiales.limite} total={datos.materiales.total} setPagina={setPagina} etiqueta="Paginación de materiales" />
        </>}
    </section>;
}
