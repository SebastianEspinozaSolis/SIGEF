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
    return <section className="alpha">
        <Link to="/alpha/articulos">Volver a artículos</Link><h1>Informe de bodega</h1>
        <p>Existencias actuales y movimientos de hasta 30 días. Máximo 200 filas entre ambas tablas; si se supera, acota la búsqueda. No se omiten filas.</p>
        <form className="alpha-filtros" onSubmit={consultar}>
            <label>Desde<input type="date" required value={form.desde} onChange={e=>setForm({...form,desde:e.target.value})} /></label>
            <label>Hasta<input type="date" required value={form.hasta} onChange={e=>setForm({...form,hasta:e.target.value})} /></label>
            <label>Código, nombre o código de barras<input type="search" maxLength={150} value={form.q} onChange={e=>setForm({...form,q:e.target.value})} /></label>
            <button disabled={cargando || exportando}>Consultar</button>
        </form>
        {mensaje && <p role="alert">{mensaje}</p>}
        {cargando && <p role="status">Consultando bodega…</p>}
        {error && <p role="alert">{error.message} <button onClick={recargar}>Reintentar</button></p>}
        {datos && <>
            <p>Movimientos del {datos.desde} al {datos.hasta}. Búsqueda: {datos.q || 'Todos'}. Generado: {new Date(datos.generado_en).toLocaleString('es-CL',{timeZone:'America/Santiago'})}.</p>
            <p>Artículos activos: <strong>{datos.indicadores.activos}</strong> · Críticos: <strong>{datos.indicadores.criticos}</strong> · Con material comprometido: <strong>{datos.indicadores.comprometidos}</strong></p>
            <button disabled={exportando} onClick={pdf}>{exportando?'Generando PDF…':'Descargar PDF'}</button>
            <p>El PDF consulta de nuevo los datos con estos filtros; puede reflejar movimientos posteriores a esta vista.</p>
            <h2>Existencias actuales — críticos primero</h2><p>No representan el stock al cierre del período. Se incluyen solo artículos activos.</p>
            <div className="alpha-tabla"><table><thead><tr>{['Artículo','Ubicación','Unidad','Actual','Comprometido','Disponible','Mínimo','Estado'].map(t=><th key={t}>{t}</th>)}</tr></thead>
                <tbody>{datos.existencias.map(a=><tr key={a.id_articulo}><td>{a.codigo_interno} — {a.nombre}</td><td>{a.bodega_sector} / {a.ubicacion_bodega}</td><td>{a.unidad_medida}</td>{['stock_actual','stock_comprometido','disponible','stock_minimo'].map(k=><td key={k}>{cantidadVisible(a[k])}</td>)}<td>{a.critico?'Crítico':'Normal'}</td></tr>)}</tbody></table></div>
            {!datos.existencias.length && <p>No hay artículos activos para esta búsqueda.</p>}
            <h2>Movimientos netos del período</h2><p>Incluye artículos inactivos. Las reversas descuentan del tipo original y pueden producir netos negativos al corregir otro período. Uso interno es asignación, no consumo; no se suma al egreso.</p>
            <div className="alpha-tabla"><table><thead><tr>{['Artículo','Tipo','Unidad','Cantidad neta','Registros','Reversas incluidas'].map(t=><th key={t}>{t}</th>)}</tr></thead>
                <tbody>{datos.movimientos.map(m=><tr key={`${m.id_articulo}-${m.tipo}`}><td>{m.codigo_interno} — {m.nombre}</td><td>{nombresMovimiento[m.tipo] || m.tipo}</td><td>{m.unidad_medida}</td><td>{cantidadVisible(m.cantidad)}</td><td>{m.registros}</td><td>{m.reversas}</td></tr>)}</tbody></table></div>
            {!datos.movimientos.length && <p>No hay movimientos para estos filtros.</p>}
        </>}
    </section>;
}
