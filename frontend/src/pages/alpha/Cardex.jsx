/*
 * Historial y consulta de movimientos de inventario, con sus filtros y datos de trazabilidad.
 * Las correcciones se realizan mediante las acciones disponibles, como reversar; conserva la relación entre movimiento, artículo y obra.
 */

import { pesos } from '../../utils/importes';
import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import useRegistro from '../../hooks/useRegistro';
import ErrorCarga from '../../components/ErrorCarga';
import './alpha.css';
import BotonExcel from '../../components/BotonExcel';
import IngresoArticulo from './IngresoArticulo';
import FormularioMovimiento from './FormularioMovimiento';
import { cantidadVisible, tiposMovimiento } from '../../utils/movimientos';

export default function Cardex() {
    const { id } = useParams();
    const { state, key } = useLocation();
    // Cambiar de artículo descarta la página y las respuestas del artículo anterior.
    return <HistorialArticulo key={`${id}-${key}`} id={id} conteo={state?.conteo?.idArticulo === Number(id) ? state.conteo : null} />;
}

function HistorialArticulo({ id, conteo }) {
    const [mostrarFormulario, setMostrarFormulario] = useState(Boolean(conteo));
    const [tipo, setTipo] = useState(conteo ? 'AJUSTE' : 'INGRESO');
    const [pagina, setPagina] = useState(1);
    const [fechas,setFechas]=useState({desde:'',hasta:''});
    const { datos, error, cargando, recargar } = useRegistro(`/api/articulos/${id}/cardex?${new URLSearchParams({ pagina,...fechas })}`);
    const existencias = useRegistro(conteo && mostrarFormulario ? `/api/articulos/${id}` : null);
    // El aviso es informativo: un ajuste posterior puede corresponder a otro motivo o haberse revertido.
    const ultimoAjuste = datos?.articulo.ultimo_ajuste;
    const ajustePosterior = ultimoAjuste && conteo?.fechaFinalizacion &&
        new Date(ultimoAjuste.fecha_hora).getTime() > new Date(conteo.fechaFinalizacion).getTime();
    return <section className="alpha">
        {mostrarFormulario
            ? <button type="button" onClick={() => setMostrarFormulario(false)}>Volver al historial</button>
            : <Link to="/alpha/articulos">Volver a artículos</Link>}
        {conteo && <p><Link to={`/alpha/inventario-fisico/${conteo.id}`}>Volver al conteo #{conteo.id}</Link></p>}
        <h1>{mostrarFormulario ? 'Nuevo movimiento' : 'Movimientos del artículo'}</h1>
        {error && <ErrorCarga error={error} noEncontrado="Artículo no encontrado."
            volver="/alpha/articulos" etiqueta="Volver a artículos"
            reintentar={recargar} />}
        {cargando ? <p role="status">Cargando movimientos…</p> : !error && datos && <>
            <h2>{datos.articulo.codigo_interno} — {datos.articulo.nombre}</h2>
            {!mostrarFormulario && <>
                <p>{datos.total} movimientos registrados · Unidad: {datos.articulo.unidad_medida}</p>
                <button type="button" disabled={!datos.articulo.activo} onClick={() => setMostrarFormulario(true)}>Generar movimiento</button>
            </>}
            {!datos.articulo.activo && <p role="status">Artículo inactivo: no se pueden generar movimientos.</p>}
            {mostrarFormulario && datos.articulo.activo && <section aria-labelledby="titulo-movimiento">
                {conteo && tipo === 'AJUSTE' && <aside>
                    <p>Diferencia del conteo #{conteo.id}: <strong>{cantidadVisible(conteo.diferencia)} {datos.articulo.unidad_medida}</strong>.</p>
                    <p>El stock puede haber cambiado desde el conteo. Revisa la cantidad y completa la justificación; no se aplica ningún ajuste automáticamente.</p>
                    {ajustePosterior && <p role="status"><strong>Este artículo tuvo un ajuste posterior al conteo:</strong> {cantidadVisible(ultimoAjuste.cantidad)} {datos.articulo.unidad_medida} el {new Date(ultimoAjuste.fecha_hora).toLocaleString('es-CL', { timeZone: 'America/Santiago' })}. Tenlo en cuenta antes de registrar otro.</p>}
                    {existencias.cargando && <p role="status">Consultando stock actual…</p>}
                    {existencias.error && <p role="alert">No se pudo consultar el stock actual. <button type="button" onClick={existencias.recargar}>Reintentar</button></p>}
                    {existencias.datos && <p>Stock al abrir el formulario: total {cantidadVisible(existencias.datos.stock_actual)}, comprometido {cantidadVisible(existencias.datos.stock_comprometido)}, disponible {cantidadVisible(existencias.datos.stock_disponible)} {datos.articulo.unidad_medida}.</p>}
                </aside>}
                <h3 id="titulo-movimiento">Datos del movimiento</h3>
                <label>Tipo de movimiento
                    <select value={tipo} onChange={(e) => setTipo(e.target.value)}>
                        {tiposMovimiento.map(([valor, nombre]) => <option key={valor} value={valor}>{nombre}</option>)}
                    </select>
                </label>
                {/* Cambiar de tipo reinicia los campos específicos para evitar mezclar sus datos. */}
                <BorradorMovimiento disponible={datos.articulo.stock_disponible} key={tipo} justificacionInicial={conteo && tipo === 'AJUSTE' ? `Diferencia detectada en conteo #${conteo.id}. ` : ''} tipo={tipo} unidad={datos.articulo.unidad_medida} idArticulo={id} onConfirmado={() => {
                    setMostrarFormulario(false); setPagina(1); recargar();
                }} />
            </section>}
            {!mostrarFormulario && <>
            <h3>Historial de movimientos</h3>
            <div className="alpha-filtros">
                <label>Desde<input type="date" value={fechas.desde} max={fechas.hasta || undefined} onChange={e=>{setFechas({...fechas,desde:e.target.value});setPagina(1);}} /></label>
                <label>Hasta<input type="date" value={fechas.hasta} min={fechas.desde || undefined} onChange={e=>{setFechas({...fechas,hasta:e.target.value});setPagina(1);}} /></label>
                <BotonExcel ruta={`/api/articulos/${id}/cardex/excel?${new URLSearchParams(fechas)}`} nombre={`cardex-${id}.xlsx`} />
            </div>
            <div className="alpha-tabla"><table>
                <thead><tr>{['Movimiento', 'Fecha', 'Tipo', 'Cantidad', 'Costo unitario (CLP)', 'Responsable', 'Receptor', 'Obra', 'Movimiento de origen', 'Justificación'].map((t) => <th key={t}>{t}</th>)}</tr></thead>
                <tbody>{datos.registros.map((m) => <tr key={m.id_movimiento}>
                    <td>#{m.id_movimiento}</td><td>{new Date(m.fecha_hora).toLocaleString('es-CL', { timeZone: 'America/Santiago' })}</td><td>{tiposMovimiento.find(([valor]) => valor === m.tipo_movimiento)?.[1] || m.tipo_movimiento}</td>
                    <td>{cantidadVisible(m.cantidad)}</td><td>{pesos(m.costo_unitario)}</td><td>{m.nombres} {m.apellidos}</td>
                    <td>{m.receptor_nombres ? `${m.receptor_nombres} ${m.receptor_apellidos}` : '—'}</td>
                    <td>{m.id_obra ?? '—'}</td><td>{(m.id_movimiento_revertido || m.id_movimiento_origen) ? `${tiposMovimiento.find(([valor]) => valor === m.tipo_movimiento_original)?.[1] || 'Movimiento'} #${m.id_movimiento_revertido || m.id_movimiento_origen} — ${m.cantidad_original == null ? '—' : cantidadVisible(m.cantidad_original)} ${datos.articulo.unidad_medida}` : '—'}</td><td>{m.justificacion || '—'}</td>
                </tr>)}</tbody>
            </table></div>
            {datos.registros.length === 0 && <p>Este artículo aún no tiene movimientos registrados.</p>}
            <nav aria-label="Paginación de movimientos">
                <button disabled={pagina <= 1} onClick={() => { setPagina((p) => p - 1); }}>Anterior</button>
                <span>Página {pagina}</span><button disabled={pagina * datos.limite >= datos.total} onClick={() => { setPagina((p) => p + 1); }}>Siguiente</button>
            </nav>
            </>}
        </>}
    </section>;
}

function BorradorMovimiento({ disponible, tipo, unidad, idArticulo, onConfirmado, justificacionInicial }) {
    return tipo === 'INGRESO'
        ? <IngresoArticulo disponible={disponible} idArticulo={idArticulo} unidad={unidad} onConfirmado={onConfirmado} />
        : <FormularioMovimiento disponible={disponible} justificacionInicial={justificacionInicial} tipo={tipo} unidad={unidad} idArticulo={idArticulo} onConfirmado={onConfirmado} />;
}
