/*
 * Historial y consulta de movimientos de inventario, con sus filtros y datos de trazabilidad.
 * Las correcciones se realizan mediante las acciones disponibles, como reversar; conserva la relación entre movimiento, artículo y obra.
 */

import { pesos } from '../../utils/importes';
import { Fragment, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import useRegistro from '../../hooks/useRegistro';
import ErrorCarga from '../../components/ErrorCarga';
import './alpha.css';
import BotonExcel from '../../components/BotonExcel';
import IngresoArticulo from './IngresoArticulo';
import FormularioMovimiento from './FormularioMovimiento';
import { cantidadVisible, tiposMovimiento } from '../../utils/movimientos';

const unidadesLegibles = { UN: ['unidad', 'unidades'], M: ['metro', 'metros'], M2: ['metro cuadrado', 'metros cuadrados'], M3: ['metro cúbico', 'metros cúbicos'], KG: ['kilogramo', 'kilogramos'], L: ['litro', 'litros'] };
const cantidadConUnidad = (cantidad, unidad) => `${cantidadVisible(cantidad)} ${unidadesLegibles[unidad]?.[Number(cantidad) === 1 ? 0 : 1] || unidad}`;

export default function Cardex() {
    const { id } = useParams();
    const { state, key, search } = useLocation();
    // Cambiar de artículo descarta la página y las respuestas del artículo anterior.
    const referencia = new URLSearchParams(search).get('conteo');
    return <HistorialArticulo key={`${id}-${key}`} id={id} conteo={referencia ? {id:referencia} : state?.conteo?.idArticulo === Number(id) ? state.conteo : null} />;
}

function HistorialArticulo({ id, conteo }) {
    const navigate = useNavigate();
    const [mostrarFormulario, setMostrarFormulario] = useState(Boolean(conteo));
    const [tipo, setTipo] = useState(conteo ? 'AJUSTE' : 'INGRESO');
    const [pagina, setPagina] = useState(1);
    const [detalleAbierto, setDetalleAbierto] = useState(null);
    const [fechas,setFechas]=useState({desde:'',hasta:''});
    const { datos, error, cargando, recargar } = useRegistro(`/api/articulos/${id}/cardex?${new URLSearchParams({ pagina,...fechas })}`);
    const referencia = useRegistro(conteo && mostrarFormulario ? `/api/movimientos/${id}/conteo/${encodeURIComponent(conteo.id)}` : null);
    // El aviso es informativo: un ajuste posterior puede corresponder a otro motivo o haberse revertido.
    const ultimoAjuste = datos?.articulo.ultimo_ajuste;
    const ajustePosterior = ultimoAjuste && referencia.datos?.fecha_finalizacion &&
        new Date(ultimoAjuste.fecha_hora).getTime() > new Date(referencia.datos.fecha_finalizacion).getTime();
    function volverAlHistorial() {
        // La referencia del conteo solo corresponde al ajuste que se está preparando.
        if (conteo) {
            navigate(`/inventario/articulos/${id}/movimientos`, { replace: true, state: null });
            return;
        }
        setMostrarFormulario(false);
        setPagina(1);
        recargar();
    }
    return <section className="alpha alpha-cardex">
        {conteo ? <Link className="boton" to={`/inventario/conteos/${conteo.id}`}><i className="bi bi-arrow-left" aria-hidden="true" /> Volver al conteo #{conteo.id}</Link> : mostrarFormulario
            ? <button type="button" onClick={volverAlHistorial}>Volver al historial</button>
            : <Link className="boton" to="/inventario/articulos">Volver a artículos</Link>}
        <header className="encabezado-pagina">
            <h1>{conteo ? 'Ajuste por conteo' : mostrarFormulario ? 'Nuevo movimiento' : 'Movimientos del artículo'}</h1>
            {!mostrarFormulario && datos && !error && !cargando && <button type="button" className="boton-principal" disabled={!datos.articulo.activo} onClick={() => setMostrarFormulario(true)}>
                <i className="bi bi-plus-lg" aria-hidden="true" /> Nuevo movimiento
            </button>}
        </header>
        {error && <ErrorCarga mostrarVolver={false} error={error} noEncontrado="Artículo no encontrado."
            volver="/inventario/articulos" etiqueta="Volver a artículos"
            reintentar={recargar} />}
        {cargando ? <p role="status">Cargando movimientos…</p> : !error && datos && <>
            <div className="alpha-cardex-articulo">
                <div><p>{datos.articulo.codigo_interno}</p><h2>{datos.articulo.nombre}</h2></div>
                <dl><dt>Disponible en bodega</dt><dd>{cantidadConUnidad(datos.articulo.stock_disponible, datos.articulo.unidad_medida)}</dd></dl>
            </div>
            {!datos.articulo.activo && <p role="status">Artículo inactivo: no se pueden generar movimientos.</p>}
            {mostrarFormulario && datos.articulo.activo && <section className="alpha-cardex-formulario" aria-labelledby="titulo-movimiento">
                {conteo && tipo === 'AJUSTE' && <aside>
                    <h3>Referencia del conteo #{conteo.id}</h3>
                    {referencia.datos && <dl className="alpha-movimiento-respaldo">
                        <div><dt>Sistema al contar</dt><dd>{cantidadConUnidad(referencia.datos.stock_sistema,datos.articulo.unidad_medida)}</dd></div>
                        <div><dt>Cantidad contada</dt><dd>{cantidadConUnidad(referencia.datos.stock_fisico,datos.articulo.unidad_medida)}</dd></div>
                        <div><dt>Diferencia detectada</dt><dd>{cantidadConUnidad(referencia.datos.diferencia,datos.articulo.unidad_medida)}</dd></div>
                        <div><dt>Ajustado vigente</dt><dd>{cantidadConUnidad(referencia.datos.total_ajustado,datos.articulo.unidad_medida)}</dd></div>
                        <div><dt>Diferencia pendiente</dt><dd>{cantidadConUnidad(referencia.datos.diferencia_pendiente,datos.articulo.unidad_medida)}</dd></div>
                        <div><dt>Disponible ahora en bodega</dt><dd>{cantidadConUnidad(referencia.datos.stock_disponible,datos.articulo.unidad_medida)}</dd></div>
                    </dl>}
                    <p>El stock puede haber cambiado desde el conteo. Revisa la cantidad y completa la justificación; no se aplica ningún ajuste automáticamente.</p>
                    {ajustePosterior && <p role="status"><strong>Este artículo tuvo un ajuste posterior al conteo:</strong> {cantidadConUnidad(ultimoAjuste.cantidad, datos.articulo.unidad_medida)} el {new Date(ultimoAjuste.fecha_hora).toLocaleString('es-CL', { timeZone: 'America/Santiago' })}. Tenlo en cuenta antes de registrar otro.</p>}
                    {referencia.cargando && <p role="status">Consultando conteo y stock vigente…</p>}
                    {referencia.error && <p role="alert">{referencia.error.message} <button type="button" onClick={referencia.recargar}>Reintentar</button></p>}
                    {referencia.datos && Number(referencia.datos.stock_sistema)!==Number(referencia.datos.stock_disponible) && <p role="status">El stock vigente es distinto al registrado al contar. Revisa los movimientos posteriores antes de confirmar la cantidad.</p>}
                </aside>}
                <h3 id="titulo-movimiento">Datos del movimiento</h3>
                <label className="alpha-cardex-tipo">Tipo de movimiento
                    <select value={tipo} disabled={Boolean(conteo)} onChange={(evento) => setTipo(evento.target.value)}>
                        {tiposMovimiento.filter(([valor])=>conteo ? valor==='AJUSTE' : valor!=='AJUSTE').map(([valor, nombre]) => <option key={valor} value={valor}>{nombre}</option>)}
                    </select>
                </label>
                {/* Cambiar de tipo reinicia los campos específicos para evitar mezclar sus datos. */}
                {tipo==='AJUSTE' && referencia.datos && Number(referencia.datos.diferencia_pendiente)===0 && <p role="status">La diferencia de este conteo ya está ajustada.</p>}
                {(tipo!=='AJUSTE' || (referencia.datos && Number(referencia.datos.diferencia_pendiente)!==0)) && <BorradorMovimiento disponible={referencia.datos?.stock_disponible ?? datos.articulo.stock_disponible} key={tipo} conteo={tipo==='AJUSTE'?referencia.datos:null} justificacionInicial={conteo && tipo === 'AJUSTE' ? `Diferencia detectada en conteo #${conteo.id}. ` : ''} tipo={tipo} unidad={datos.articulo.unidad_medida} idArticulo={id} onConfirmado={() => {
                    if (conteo) {
                        navigate(`/inventario/conteos/${conteo.id}`, { replace: true, state: { ajusteRegistrado: { idInventario: String(conteo.id), mensaje: 'Ajuste registrado correctamente.' } } });
                        return;
                    }
                    volverAlHistorial();
                }} />}
            </section>}
            {!mostrarFormulario && <>
            <h2>Historial de movimientos</h2>
            <div className="alpha-filtros">
                <label>Desde<input type="date" value={fechas.desde} max={fechas.hasta || undefined} onChange={evento=>{
                    setFechas({...fechas,desde:evento.target.value});
                    setPagina(1);
                }} /></label>
                <label>Hasta<input type="date" value={fechas.hasta} min={fechas.desde || undefined} onChange={evento=>{
                    setFechas({...fechas,hasta:evento.target.value});
                    setPagina(1);
                }} /></label>
                <BotonExcel ruta={`/api/articulos/${id}/cardex/excel?${new URLSearchParams(fechas)}`} nombre={`cardex-${id}.xlsx`} />
                {(fechas.desde || fechas.hasta) && <button type="button" onClick={() => {
                    setFechas({desde:'',hasta:''});
                    setPagina(1);
                    setDetalleAbierto(null);
                }}>Quitar fechas</button>}
            </div>
            <p>{datos.total} movimientos encontrados{fechas.desde || fechas.hasta ? ' para estas fechas' : ''}.</p>
            <div className="alpha-tabla"><table>
                <thead><tr>{['Movimiento', 'Fecha', 'Cantidad', 'Destino', 'Detalle'].map((tareaCatalogo) => <th key={tareaCatalogo} scope="col">{tareaCatalogo}</th>)}</tr></thead>
                <tbody>{datos.registros.map((material) => <Fragment key={material.id_movimiento}>
                    <tr>
                        <td><strong>{tiposMovimiento.find(([valor]) => valor === material.tipo_movimiento)?.[1] || material.tipo_movimiento}</strong><p>#{material.id_movimiento}</p></td>
                        <td>{new Date(material.fecha_hora).toLocaleDateString('es-CL', { timeZone: 'America/Santiago' })}</td>
                        <td>{cantidadConUnidad(material.cantidad, datos.articulo.unidad_medida)}</td>
                        <td>{material.id_obra ? `Obra #${material.id_obra}` : material.receptor_nombres ? `${material.receptor_nombres} ${material.receptor_apellidos || ''}` : '—'}</td>
                        <td><button type="button" aria-expanded={detalleAbierto === material.id_movimiento} aria-controls={`detalle-movimiento-${material.id_movimiento}`}
                            onClick={() => setDetalleAbierto(detalleAbierto === material.id_movimiento ? null : material.id_movimiento)}>
                            {detalleAbierto === material.id_movimiento ? 'Ocultar detalle' : 'Ver detalle'}
                        </button></td>
                    </tr>
                    {detalleAbierto === material.id_movimiento && <tr id={`detalle-movimiento-${material.id_movimiento}`}><td colSpan={5}>
                        <dl className="alpha-movimiento-detalle" aria-label={`Detalle del movimiento ${material.id_movimiento}`}>
                            <div><dt>Fecha y hora</dt><dd>{new Date(material.fecha_hora).toLocaleString('es-CL', { timeZone: 'America/Santiago' })}</dd></div>
                            <div><dt>Responsable</dt><dd>{material.nombres} {material.apellidos}</dd></div>
                            <div><dt>Costo unitario (CLP)</dt><dd>{pesos(material.costo_unitario)}</dd></div>
                            <div><dt>Receptor</dt><dd>{material.receptor_nombres ? `${material.receptor_nombres} ${material.receptor_apellidos || ''}` : '—'}</dd></div>
                            <div><dt>Obra</dt><dd>{material.id_obra ? `Obra #${material.id_obra}` : '—'}</dd></div>
                            <div><dt>Movimiento de origen</dt><dd>{(material.id_movimiento_revertido || material.id_movimiento_origen) ? `${tiposMovimiento.find(([valor]) => valor === material.tipo_movimiento_original)?.[1] || 'Movimiento'} #${material.id_movimiento_revertido || material.id_movimiento_origen} — ${cantidadConUnidad(material.cantidad_original, datos.articulo.unidad_medida)}` : '—'}</dd></div>
                            <div><dt>Justificación</dt><dd>{material.justificacion || 'Sin justificación registrada'}</dd></div>
                        </dl>
                    </td></tr>}
                </Fragment>)}</tbody>
            </table></div>
            {datos.registros.length === 0 && <p>{fechas.desde || fechas.hasta ? 'No hay movimientos para estas fechas.' : 'Este artículo aún no tiene movimientos registrados.'}</p>}
            <nav aria-label="Paginación de movimientos">
                <button disabled={pagina <= 1} onClick={() => {
                    setPagina((paginaActual) => paginaActual - 1);
                }}>Anterior</button>
                <span>Página {pagina}</span><button disabled={pagina * datos.limite >= datos.total} onClick={() => {
                    setPagina((paginaActual) => paginaActual + 1);
                }}>Siguiente</button>
            </nav>
            </>}
        </>}
    </section>;
}

function BorradorMovimiento({ disponible, tipo, unidad, idArticulo, onConfirmado, justificacionInicial, conteo }) {
    return tipo === 'INGRESO'
        ? <IngresoArticulo disponible={disponible} idArticulo={idArticulo} unidad={unidad} onConfirmado={onConfirmado} />
        : <FormularioMovimiento disponible={disponible} conteo={conteo} justificacionInicial={justificacionInicial} tipo={tipo} unidad={unidad} idArticulo={idArticulo} onConfirmado={onConfirmado} />;
}
