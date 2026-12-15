import { cantidadVisible } from '../../utils/movimientos';
/*
 * Detalle de un conteo: permite ingresar las cantidades físicas de los artículos y revisar sus diferencias.
 * Conserva la referencia de stock del conteo. Cerrarlo registra el resultado; los ajustes de inventario se realizan por su flujo correspondiente.
 */

import { Fragment, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api } from '../../api/cliente';
import ErrorCarga from '../../components/ErrorCarga';
import './alpha.css';

const nombreUnidad = codigo => ({ UN: 'Unidades', M: 'Metros', M2: 'Metros cuadrados', M3: 'Metros cúbicos', KG: 'Kilogramos', L: 'Litros' })[codigo] || codigo;

export default function ConteoInventario() {
    const { id } = useParams();
    const { state } = useLocation();
    // Cada inventario conserva su propio formulario y descarta solicitudes anteriores al salir.
    return <DetalleConteo key={id} id={id} mensajeInicial={state?.ajusteRegistrado?.idInventario === String(id) ? state.ajusteRegistrado.mensaje : ''} />;
}

function EditorConteo({ articulo, cantidad, cambiarCantidad, guardar, cancelar, guardando, error }) {
    const entrada = useRef(null);
    useEffect(() => {
        // Lleva al campo de la fila abierta, tambi?n al editar un conteo existente.
        entrada.current?.focus({ preventScroll: true });
        entrada.current?.scrollIntoView({ block: 'nearest' });
    }, []);
    return <form className="alpha-editor-conteo" onSubmit={guardar} aria-label={`Contar ${articulo.nombre}`}>
        <strong>{articulo.nombre}</strong>
        <fieldset disabled={guardando}>
            <label>Cantidad contada en bodega ({nombreUnidad(articulo.unidad_medida).toLowerCase()})
                <input ref={entrada} type="number" min="0"
                    max={articulo.unidad_medida === 'UN' ? '999999999' : '999999999.999'}
                    step={articulo.unidad_medida === 'UN' ? '1' : '0.001'} required
                    value={cantidad} onChange={(evento) => cambiarCantidad(evento.target.value)} />
            </label>
            {error && <p role="alert">{error}</p>}
            <div className="alpha-editor-conteo-acciones">
                <button type="submit">{guardando ? 'Guardando...' : 'Guardar conteo'}</button>
                <button type="button" onClick={cancelar}>Cancelar</button>
            </div>
        </fieldset>
    </form>;
}

function DetalleConteo({ id, mensajeInicial }) {
    const [inventario, setInventario] = useState(null);
    const [errorCarga, setErrorCarga] = useState(null);
    const [cargando, setCargando] = useState(true);
    const [version, setVersion] = useState(0);
    const [busqueda, setBusqueda] = useState('');
    const [pagina, setPagina] = useState(1);
    const [articulos, setArticulos] = useState({ registros: [], total: 0 });
    const [buscando, setBuscando] = useState(true);
    const [errorBusqueda, setErrorBusqueda] = useState('');
    const [seleccionado, setSeleccionado] = useState(null);
    const [cantidad, setCantidad] = useState('');
    const [guardando, setGuardando] = useState(false);
    const [error, setError] = useState('');
    const [ok, setOk] = useState(mensajeInicial || '');
    const [confirmar, setConfirmar] = useState(false);
    const [soloDiferencias, setSoloDiferencias] = useState(false);

    useEffect(() => {
        let vigente = true;
        api(`/api/inventario-fisico/${id}`)
            .then((registro) => {
                if (vigente) setInventario(registro);
            })
            .catch((errorOperacion) => {
                if (vigente) setErrorCarga(errorOperacion);
            })
            .finally(() => {
                if (vigente) setCargando(false);
            });
        return () => {
            vigente = false;
        };
    }, [id, version]);

    const enProceso = inventario?.estado === 'En proceso';
    useEffect(() => {
        if (!enProceso) return;
        let vigente = true;
        const temporizador = setTimeout(() => {
            setBuscando(true);
            setErrorBusqueda('');
            api(`/api/inventario-fisico/articulos?${new URLSearchParams({ q: busqueda, pagina })}`)
                .then((registro) => {
                    if (vigente) setArticulos(registro);
                })
                .catch((errorOperacion) => {
                    if (vigente) setErrorBusqueda(errorOperacion.message);
                })
                .finally(() => {
                    if (vigente) setBuscando(false);
                });
        }, 250);
        return () => {
            vigente = false;
            clearTimeout(temporizador);
        };
    }, [enProceso, busqueda, pagina, id, version]);

    function seleccionar(articulo) {
        setSeleccionado(articulo);
        const anterior = inventario.detalles.find((datosRegistro) => datosRegistro.id_articulo === articulo.id_articulo);
        setCantidad(anterior ? String(Number(anterior.stock_fisico)) : '');
        setError('');
        setOk('');
        setConfirmar(false);
    }

    function cerrarEditor() {
        setSeleccionado(null);
        setCantidad('');
        setError('');
    }

    async function guardar(evento) {
        evento.preventDefault();
        setGuardando(true);
        setError('');
        setOk('');
        try {
            const detalle = await api(`/api/inventario-fisico/${id}/articulos/${seleccionado.id_articulo}`, {
                method: 'PUT', body: { stock_fisico: cantidad },
            });
            // Actualiza la evidencia devuelta por la API sin repetir un guardado si falla una recarga.
            setInventario((actual) => {
                const detalles = [...actual.detalles.filter((datosRegistro) => datosRegistro.id_articulo !== detalle.id_articulo),
                    { ...seleccionado, ...detalle }].sort((articuloCatalogo, b) => articuloCatalogo.id_articulo - b.id_articulo);
                return { ...actual, detalles, total_contados: detalles.length,
                    total_con_diferencia: detalles.filter((datosRegistro) => Number(datosRegistro.diferencia) !== 0).length };
            });
            setOk(`Conteo guardado. Diferencia: ${cantidadVisible(detalle.diferencia)} ${nombreUnidad(seleccionado.unidad_medida).toLowerCase()}. No se modificó el stock.`);
            setSeleccionado(null);
            setCantidad('');
        } catch (errorOperacion) {
            setError(errorOperacion.errores?.stock_fisico || errorOperacion.message);
        }
        finally {
            setGuardando(false);
        }
    }

    async function finalizar() {
        setGuardando(true);
        setError('');
        setOk('');
        try {
            const cabecera = await api(`/api/inventario-fisico/${id}/finalizar`, { method: 'PATCH' });
            setInventario((actual) => ({ ...actual, ...cabecera }));
            setConfirmar(false);
            setSeleccionado(null);
            setOk('Conteo finalizado. Las diferencias no se aplicaron al stock.');
        } catch (errorOperacion) {
            setError(errorOperacion.message);
        }
        finally {
            setGuardando(false);
        }
    }

    const contados = new Set(inventario?.detalles.map((datosRegistro) => datosRegistro.id_articulo));
    // La paginación sigue siendo la del catálogo; se ocultan los ya contados en cada página.
    const pendientes = articulos.registros.filter((articuloCatalogo) => !contados.has(articuloCatalogo.id_articulo));
    const detallesVisibles = (inventario?.detalles ?? []).filter((datosRegistro) => !soloDiferencias || Number(datosRegistro.diferencia) !== 0);
    const editor = seleccionado && <EditorConteo key={seleccionado.id_articulo} articulo={seleccionado}
        cantidad={cantidad} cambiarCantidad={setCantidad} guardar={guardar} cancelar={cerrarEditor}
        guardando={guardando} error={error} />;

    return <section className="alpha alpha-conteo">
        <Link className="boton" to="/inventario/conteos"><i className="bi bi-arrow-left" aria-hidden="true" /> Volver a inventario físico</Link>
        <h1>Conteo #{id}</h1>
        {cargando && <p role="status">Cargando conteo…</p>}
        {errorCarga && <ErrorCarga mostrarVolver={false} error={errorCarga} noEncontrado="Conteo no encontrado."
            volver="/inventario/conteos" etiqueta="Volver a inventario físico"
            reintentar={() => {
                setCargando(true);
                setErrorCarga(null);
                setVersion((valorActual) => valorActual + 1);
            }} />}
        {!errorCarga && inventario && <>
            <dl className="alpha-informe-indicadores">
                <div><dt>Estado del conteo</dt><dd>{inventario.estado}</dd></div>
                <div><dt>Artículos contados</dt><dd>{inventario.total_contados ?? 0}</dd></div>
                <div><dt>Con diferencias</dt><dd className={inventario.total_con_diferencia ? 'alpha-critico' : undefined}>{inventario.total_con_diferencia ?? 0}</dd></div>
            </dl>
            <details><summary>Cómo funciona este conteo</summary>
                <p>Cuenta solo lo que hay en bodega, sin incluir lo asignado a técnicos.</p>
                <p>El esperado en bodega se guarda con el primer conteo de cada artículo y se conserva al corregirlo. La diferencia compara lo contado con esa referencia.</p>
                <p>Finalizar conserva el resultado y no modifica el stock. Los ajustes se revisan y registran por separado.</p>
            </details>
            {enProceso && <>
                <h2>Artículos pendientes</h2>
                <p>Selecciona «Contar» para ingresar la cantidad junto al artículo.</p>
                <div className="alpha-filtros"><label>Buscar por nombre o código<input type="search" maxLength={150} value={busqueda} disabled={guardando}
                    onChange={(evento) => {
                        cerrarEditor();
                        setBusqueda(evento.target.value);
                        setPagina(1);
                        setBuscando(true);
                    }} /></label></div>
                {errorBusqueda && <p role="alert">{errorBusqueda} <button onClick={() => setVersion((valorActual) => valorActual + 1)}>Reintentar</button></p>}
                {buscando ? <p role="status">Buscando artículos…</p> : !errorBusqueda && <>
                    <div className="alpha-tabla"><table>
                        <thead><tr><th>Artículo</th><th>Unidad</th><th>Acción</th></tr></thead>
                        <tbody>{pendientes.map((articuloCatalogo) => <Fragment key={articuloCatalogo.id_articulo}><tr>
                            <td><strong>{articuloCatalogo.nombre}</strong><p>{articuloCatalogo.codigo_interno}</p></td><td>{nombreUnidad(articuloCatalogo.unidad_medida)}</td>
                            <td><button disabled={guardando} aria-expanded={seleccionado?.id_articulo === articuloCatalogo.id_articulo} onClick={() => seleccionar(articuloCatalogo)}>Contar</button></td>
                        </tr>{seleccionado?.id_articulo === articuloCatalogo.id_articulo && <tr><td colSpan={3}>{editor}</td></tr>}</Fragment>)}</tbody>
                    </table></div>
                    {pendientes.length === 0 && <p>{articulos.registros.length === 0
                        ? 'No hay artículos para esta búsqueda.'
                        : 'Los artículos de esta página ya están contados. Revisa otra página o busca otro artículo.'}</p>}
                    <nav aria-label="Paginación de artículos para contar">
                        <button disabled={guardando || pagina <= 1} onClick={() => {
                            cerrarEditor();
                            setBuscando(true);
                            setPagina((paginaActual) => paginaActual - 1);
                        }}>Anterior</button>
                        <span>Página {pagina}</span><button disabled={guardando || pagina * (articulos.limite ?? 20) >= articulos.total} onClick={() => {
                            cerrarEditor();
                            setBuscando(true);
                            setPagina((paginaActual) => paginaActual + 1);
                        }}>Siguiente</button>
                    </nav>
                </>}
            </>}
            {error && !seleccionado && <p role="alert">{error}</p>}{ok && <p role="status">{ok}</p>}
            <div className="encabezado-pagina">
                <h2>Resultados del conteo</h2>
                <label><span><input type="checkbox" checked={soloDiferencias} disabled={guardando}
                    onChange={(evento) => {
                        cerrarEditor();
                        setSoloDiferencias(evento.target.checked);
                    }} /> Solo con diferencias</span></label>
            </div>
            {inventario.estado === 'Finalizado' && <p>Los ajustes se revisan y confirman por separado. La diferencia del conteo no cambia al registrar un movimiento.</p>}
            <div className="alpha-tabla"><table>
                <thead><tr><th>Artículo</th><th>Esperado</th><th>Contado</th><th>Diferencia</th><th>Acción</th></tr></thead>
                <tbody>{detallesVisibles.map((datosRegistro) => <Fragment key={datosRegistro.id_articulo}><tr>
                    <td><strong>{datosRegistro.nombre}</strong><p>{datosRegistro.codigo_interno} · {nombreUnidad(datosRegistro.unidad_medida)}</p></td><td>{cantidadVisible(datosRegistro.stock_sistema)}</td><td>{cantidadVisible(datosRegistro.stock_fisico)}</td>
                    <td>{cantidadVisible(datosRegistro.diferencia)}
                        {!enProceso && Number(datosRegistro.diferencia)!==0 && Number(datosRegistro.diferencia_pendiente)!==0 && <p className="alpha-conteo-pendiente">Por ajustar: <strong>{cantidadVisible(datosRegistro.diferencia_pendiente)}</strong></p>}</td>
                    <td>{enProceso
                        ? <button disabled={guardando} aria-expanded={seleccionado?.id_articulo === datosRegistro.id_articulo} onClick={() => seleccionar(datosRegistro)}>Editar</button>
                        : inventario.estado === 'Finalizado' && Number(datosRegistro.diferencia) !== 0 && (Number(datosRegistro.diferencia_pendiente)===0 ? <span>Diferencia resuelta</span> : datosRegistro.es_ultimo_conteo ? <Link className="boton"
                            to={`/inventario/articulos/${datosRegistro.id_articulo}/movimientos?conteo=${encodeURIComponent(id)}`}
                            state={{ conteo: { id, idArticulo: datosRegistro.id_articulo } }}>Registrar ajuste</Link> : <span>Existe un conteo finalizado más reciente.</span>)}</td>
                </tr>{enProceso && seleccionado?.id_articulo === datosRegistro.id_articulo && <tr><td colSpan={5}>{editor}</td></tr>}</Fragment>)}</tbody>
            </table></div>
            {detallesVisibles.length === 0 && <p>{soloDiferencias ? 'No hay artículos con diferencias.' : 'Aún no hay artículos contados.'}</p>}
            {enProceso && <section className="alpha-conteo-cierre" aria-label="Finalización del conteo">
                <h2>Finalizar conteo</h2>
                {confirmar ? <div>
                <p>Al finalizar no podrás corregir este conteo. Las diferencias quedarán registradas sin aplicar ajustes.</p>
                <button disabled={guardando} onClick={finalizar}>Confirmar finalización</button>
                <button disabled={guardando} onClick={() => setConfirmar(false)}>Seguir contando</button>
            </div> : <><p>Cuando termines de revisar las cantidades, guarda el resultado definitivo del conteo.</p>
                <button disabled={guardando || seleccionado !== null} onClick={() => setConfirmar(true)}>Finalizar conteo</button></>}
            </section>}
        </>}
    </section>;
}
