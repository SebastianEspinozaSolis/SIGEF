import { nombreUnidad } from '../../utils/movimientos';
/* Informe operativo de existencias actuales y movimientos por período.
 * Permite consultar y descargar PDF; las fechas no reconstruyen stock histórico.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import useRegistro from '../../hooks/useRegistro';
import { descargar } from '../../api/cliente';
import { nombresMovimiento, cantidadVisible } from '../../utils/movimientos';
import './alpha.css';

function fechasIniciales() {
    const hasta = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Santiago' }).format(new Date());
    const desde = new Date(`${hasta}T12:00:00Z`);
    desde.setUTCDate(desde.getUTCDate() - 29);
    return { desde: desde.toISOString().slice(0, 10), hasta, q: '' };
}

export default function InformeBodega() {
    const [form, setForm] = useState(fechasIniciales);
    const [consulta, setConsulta] = useState(null);
    const [mensaje, setMensaje] = useState('');
    const [exportando, setExportando] = useState(false);
    const ruta = consulta ? `/api/articulos/informe-bodega?${new URLSearchParams(consulta)}` : null;
    const { datos, error, cargando, recargar } = useRegistro(ruta);
    function consultar(e) {
        e.preventDefault();
        const dias = (Date.parse(form.hasta) - Date.parse(form.desde)) / 86400000 + 1;
        if (!Number.isFinite(dias) || dias < 1 || dias > 30) { setMensaje('Selecciona entre 1 y 30 días, contando ambas fechas.'); return; }
        setMensaje(''); setConsulta({ ...form }); recargar();
    }
    async function pdf() {
        setExportando(true); setMensaje('');
        try { await descargar(`/api/articulos/informe-bodega/pdf?${new URLSearchParams(consulta)}`, `bodega-${consulta.desde}-${consulta.hasta}.pdf`); }
        catch (err) { setMensaje(err.message); }
        finally { setExportando(false); }
    }
    return <section className="alpha alpha-informe">
        <Link className="boton" to="/inventario/articulos"><i className="bi bi-arrow-left" aria-hidden="true" /> Volver a artículos</Link>
        <header className="encabezado-pagina">
            <h1>Informe de bodega</h1>
            {datos && <button type="button" className="boton-principal" disabled={exportando || cargando} onClick={pdf}>
                <i className="bi bi-file-earmark-pdf" aria-hidden="true" /> {exportando ? 'Generando PDF…' : 'Descargar PDF'}
            </button>}
        </header>
        <p>Consulta las existencias actuales y los movimientos de un período de hasta 30 días.</p>
        <form className="alpha-filtros" onSubmit={consultar}>
            <label>Desde<input type="date" required max={form.hasta || undefined} value={form.desde} onChange={e=>setForm({...form,desde:e.target.value})} /></label>
            <label>Hasta<input type="date" required min={form.desde || undefined} value={form.hasta} onChange={e=>setForm({...form,hasta:e.target.value})} /></label>
            <label>Código, nombre o código de barras<input type="search" maxLength={150} value={form.q} onChange={e=>setForm({...form,q:e.target.value})} /></label>
            <button type="submit" disabled={cargando || exportando}><i className="bi bi-search" aria-hidden="true" /> Consultar</button>
        </form>
        <details><summary>Alcance del informe</summary>
            <p>Las existencias muestran el stock actual, no el que había al cierre del período. El límite es de 200 filas entre ambas tablas: si se supera, acota la búsqueda; no se omiten registros.</p>
            <p>Las reversas descuentan del tipo original y pueden producir cantidades netas negativas al corregir otro período. Uso interno representa una asignación, no un consumo.</p>
            <p>El PDF vuelve a consultar los filtros del informe mostrado y puede incluir movimientos registrados después de esta consulta.</p>
        </details>
        {mensaje && <p role="alert">{mensaje}</p>}
        {cargando && <p role="status">Consultando bodega…</p>}
        {error && <p role="alert">{error.message} <button onClick={recargar}>Reintentar</button></p>}
        {datos && <>
            <h2>Resultado de la consulta</h2>
            <p>Del {datos.desde.split('-').reverse().join('-')} al {datos.hasta.split('-').reverse().join('-')}{datos.q ? ` · Búsqueda: ${datos.q}` : ' · Todos los artículos'}.</p>
            <dl className="alpha-informe-indicadores">
                <div><dt>Artículos activos</dt><dd>{datos.indicadores.activos}</dd></div>
                <div><dt>En mínimo o bajo</dt><dd className={datos.indicadores.criticos ? 'alpha-critico' : undefined}>{datos.indicadores.criticos}</dd></div>
                <div><dt>Con material comprometido</dt><dd>{datos.indicadores.comprometidos}</dd></div>
            </dl>
            <p className="alpha-informe-fecha">Consultado: {new Date(datos.generado_en).toLocaleString('es-CL',{timeZone:'America/Santiago'})}.</p>
            <h2>Existencias actuales</h2><p>Artículos activos, con los que están en mínimo o bajo al principio.</p>
            <div className="alpha-tabla"><table><thead><tr>{['Artículo','Ubicación','Unidad','Actual','Comprometido','Disponible','Mínimo','Estado'].map(t=><th key={t}>{t}</th>)}</tr></thead>
                <tbody>{datos.existencias.map(a=><tr key={a.id_articulo}><td>{a.codigo_interno} — {a.nombre}</td><td>{a.bodega_sector} / {a.ubicacion_bodega}</td><td>{nombreUnidad(a.unidad_medida)}</td>{['stock_actual','stock_comprometido','disponible','stock_minimo'].map(k=><td key={k}>{cantidadVisible(a[k])}</td>)}<td>{a.critico?'Crítico':'Normal'}</td></tr>)}</tbody></table></div>
            {!datos.existencias.length && <p>No hay artículos activos para esta búsqueda.</p>}
            <h2>Movimientos netos del período</h2><p>Cantidades agrupadas por artículo y tipo de movimiento. Incluye artículos inactivos.</p>
            <div className="alpha-tabla"><table><thead><tr>{['Artículo','Tipo','Unidad','Cantidad neta','Registros','Reversas incluidas'].map(t=><th key={t}>{t}</th>)}</tr></thead>
                <tbody>{datos.movimientos.map(m=><tr key={`${m.id_articulo}-${m.tipo}`}><td>{m.codigo_interno} — {m.nombre}</td><td>{nombresMovimiento[m.tipo] || m.tipo}</td><td>{nombreUnidad(m.unidad_medida)}</td><td>{cantidadVisible(m.cantidad)}</td><td>{m.registros}</td><td>{m.reversas}</td></tr>)}</tbody></table></div>
            {!datos.movimientos.length && <p>No hay movimientos para estos filtros.</p>}
        </>}
        {!consulta && <p role="status">Selecciona las fechas y pulsa Consultar para ver el informe.</p>}
    </section>;
}
