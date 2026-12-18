import { cantidadVisible } from '../../utils/movimientos';
/*
 * Catálogo y formulario de artículos de bodega: permite consultar registros, crearlos o editarlos según cómo se abra.
 * Mantiene búsqueda y páginas para trabajar sin descargar todos los artículos de una vez.
 */

import { pesos, evitarCambioConRueda } from '../../utils/importes';
import { Fragment, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { api } from '../../api/cliente';
import { useAuth } from '../../context/AuthContext';
import { ROLES } from '../../roles';
import './alpha.css';
import BotonExcel from '../../components/BotonExcel';

const vacio = { codigo_interno: '', codigo_barras: '', nombre: '', id_categoria: '',
    unidad_medida: '', ubicacion_bodega: '', bodega_sector: '', descripcion: '', precio_lista: '', stock_minimo: '0', activo: true };
const camposTexto = [
    ['codigo_interno', 'Código interno', 40, true], ['codigo_barras', 'Código de barras', 60, true],
    ['nombre', 'Nombre', 150, true],
    ['ubicacion_bodega', 'Ubicación en bodega', 80, true],
    ['bodega_sector', 'Número de bodega o sector', 80, true],
];

// Los códigos se validan también en el backend; las cantidades usan esta unidad.
const unidades = [['UN', 'Unidad', 'unidades'], ['M', 'Metro', 'metros'], ['M2', 'Metro cuadrado', 'metros cuadrados'],
    ['M3', 'Metro cúbico', 'metros cúbicos'], ['KG', 'Kilogramo', 'kilogramos'], ['L', 'Litro', 'litros']];

// Los códigos se conservan al guardar; las cantidades se presentan con nombres legibles.
function cantidadConUnidad(cantidad, codigo) {
    const unidad = unidades.find(([valor]) => valor === codigo);
    const nombre = unidad ? (Number(cantidad) === 1 ? unidad[1].toLowerCase() : unidad[2]) : codigo;
    return `${cantidadVisible(cantidad)} ${nombre}`;
}

async function cargarCategorias() {
    const primera = await api('/api/categorias?limite=100');
    // Carga el catálogo completo para que ninguna categoría quede fuera del selector.
    const paginas = Math.ceil(primera.total / 100);
    const siguientes = await Promise.all(Array.from({ length: Math.max(0, paginas - 1) },
        (_, indice) => api(`/api/categorias?limite=100&pagina=${indice + 2}`)));
    return [...primera.registros, ...siguientes.flatMap((pagina) => pagina.registros)];
}

export default function Articulos({ soloFormulario = false, registroInicial = null }) {
    const location = useLocation();
    const navigate = useNavigate();
    const { usuario } = useAuth();
    const mostrarFormulario = soloFormulario;
    const tituloFormulario = useRef(null);
    const [formulario, setFormulario] = useState(() => registroInicial ? Object.fromEntries(Object.keys(vacio).map((campo) => {
        const valor = registroInicial[campo] ?? vacio[campo];
        // NUMERIC llega como texto con escala fija; el campo editable no necesita ceros sobrantes.
        return [campo, campo === 'stock_minimo' ? String(Number(valor)) : valor];
    })) : vacio);
    const editando = registroInicial?.id_articulo ?? null;
    const [categorias, setCategorias] = useState([]);
    const [detalleAbierto, setDetalleAbierto] = useState(null);
    const [errorCategorias, setErrorCategorias] = useState('');
    const [filtros, setFiltros] = useState(location.state?.filtros || { q: '', id_categoria: '', activo: '', critico: '' });
    const [pagina, setPagina] = useState(location.state?.pagina || 1);
    const [datos, setDatos] = useState({ registros: [], total: 0 });
    const [version, setVersion] = useState(0);
    const [cargando, setCargando] = useState(true);
    const [guardando, setGuardando] = useState(false);
    const [error, setError] = useState('');
    const [errorListado, setErrorListado] = useState('');
    const [errores, setErrores] = useState({});
    const [ok] = useState(location.state?.mensaje || '');

    // Lleva al formulario al crear o editar desde una fila del listado.
    useEffect(() => {
        if (mostrarFormulario) tituloFormulario.current?.focus();
    }, [mostrarFormulario, editando]);

    useEffect(() => {
        let vigente = true;
        cargarCategorias().then((lista) => {
            if (vigente) setCategorias(lista);
        })
            .catch((errorOperacion) => {
                if (vigente) setErrorCategorias(errorOperacion.message);
            });
        return () => {
            vigente = false;
        };
    }, []);

    useEffect(() => {
        if (soloFormulario) return;
        let vigente = true;
        const temporizador = setTimeout(() => {
            setCargando(true);
            setErrorListado('');
            api(`/api/articulos?${new URLSearchParams({ ...filtros, pagina })}`)
                .then((resultado) => {
                    if (vigente) setDatos(resultado);
                })
                .catch((errorOperacion) => {
                    if (vigente) setErrorListado(errorOperacion.message);
                })
                .finally(() => {
                    if (vigente) setCargando(false);
                });
        }, 250);
        return () => {
            vigente = false;
            clearTimeout(temporizador);
        };
    }, [filtros, pagina, version, soloFormulario]);

    function cambiar(evento) {
        const { name, value, type, checked } = evento.target;
        setFormulario((anterior) => ({ ...anterior, [name]: type === 'checkbox' ? checked : value }));
    }
    function filtrar(campo, valor) {
        setFiltros((anteriores) => ({ ...anteriores, [campo]: valor }));
        setPagina(1);
        setCargando(true);
    }
    function volver(mensaje) {
        navigate('/inventario/articulos', { state: { ...(location.state?.retorno || {}), ...(mensaje && { mensaje }) } });
    }
    async function guardar(evento) {
        evento.preventDefault();
        setGuardando(true);
        setError('');
        setErrores({});
        try {
            await api(`/api/articulos${editando === null ? '' : `/${editando}`}`, {
                method: editando === null ? 'POST' : 'PUT', body: { ...formulario, id_categoria: Number(formulario.id_categoria) },
            });
            volver(editando === null ? 'Artículo creado' : 'Artículo actualizado');
        } catch (errorOperacion) {
            setError(errorOperacion.message);
            setErrores(errorOperacion.errores || {});
        }
        finally {
            setGuardando(false);
        }
    }
    function editar(articulo) {
        navigate(`/inventario/articulos/${articulo.id_articulo}/editar`, { state: { retorno: { filtros, pagina } } });
    }

    return <section className="alpha">
        {soloFormulario ? <button type="button" disabled={guardando} onClick={() => volver()}>Volver al catálogo</button>
            : <Link className="boton" to="/">Volver al inicio</Link>}<h1>{soloFormulario ? 'Ficha del artículo' : 'Catálogo de artículos'}</h1>
        {!soloFormulario && <>
        <p>Consulta las existencias y el historial de movimientos de cada artículo.</p>
        <nav aria-label="Opciones de artículos">
            <Link className="boton" to="/inventario/articulos/informe">Informe de bodega</Link>
            <BotonExcel ruta={`/api/articulos/excel?${new URLSearchParams(filtros)}`} nombre="existencias.xlsx" disabled={cargando} />
            <button disabled={guardando} onClick={() => navigate('/inventario/articulos/nuevo', { state: { retorno: { filtros, pagina } } })}>Crear artículo</button>
        </nav>
        {[ROLES.ADMIN, ROLES.BODEGA].includes(usuario.rol) && <p>
            <Link className="boton" to="/inventario/categorias"><i className="bi bi-tags" aria-hidden="true" /> Crear o editar categorías</Link>
        </p>}
        </>}
        {errorCategorias && <p role="alert">No se pudieron cargar las categorías: {errorCategorias}. Recarga la página para reintentar.</p>}
        {!errorCategorias && categorias.length === 0 && <p>Debe existir una categoría antes de registrar artículos.</p>}
        {mostrarFormulario && <>
        <h2 ref={tituloFormulario} tabIndex={-1}>{editando === null ? 'Nuevo artículo' : 'Editar artículo'}</h2>
        <p>Los campos con * son obligatorios.</p>
        <form onSubmit={guardar}>
            <fieldset disabled={guardando} className="alpha-campos">
                {camposTexto.map(([campo, etiqueta, maximo, requerido]) => <label key={campo}>
                    {etiqueta}{requerido ? ' *' : ' (opcional)'}
                    <input name={campo} value={formulario[campo]} maxLength={maximo} required={requerido} onChange={cambiar}
                        aria-invalid={Boolean(errores[campo])} aria-describedby={errores[campo] ? `error-${campo}` : undefined} />
                    {errores[campo] && <small id={`error-${campo}`}>{errores[campo]}</small>}
                </label>)}
                <label>Unidad de medida *
                    <select name="unidad_medida" value={formulario.unidad_medida} required onChange={cambiar} disabled={Boolean(registroInicial?.tiene_movimientos)}
                        aria-invalid={Boolean(errores.unidad_medida)}>
                        <option value="">Selecciona una unidad</option>
                        {formulario.unidad_medida && !unidades.some(([codigo]) => codigo === formulario.unidad_medida)
                            && <option value={formulario.unidad_medida} disabled>{formulario.unidad_medida} — selecciona una unidad válida</option>}
                        {unidades.map(([codigo, nombre]) => <option key={codigo} value={codigo}>{nombre}</option>)}
                    </select>
                    {errores.unidad_medida && <small>{errores.unidad_medida}</small>}
                    {registroInicial?.tiene_movimientos && <small>La unidad no puede modificarse porque el artículo ya tiene movimientos.</small>}
                </label>
                <label>Categoría *
                    <select name="id_categoria" value={formulario.id_categoria} required onChange={cambiar}>
                        <option value="">Selecciona una categoría</option>
                        {categorias.map((categoria) => <option key={categoria.id_categoria} value={categoria.id_categoria}>{categoria.nombre_categoria}</option>)}
                    </select>{errores.id_categoria && <small>{errores.id_categoria}</small>}
                </label>
                <label>Descripción (opcional)<textarea name="descripcion" maxLength={5000} value={formulario.descripcion} onChange={cambiar} />
                    {errores.descripcion && <small>{errores.descripcion}</small>}
                </label>
                <label>Precio de lista (CLP) *<input name="precio_lista" type="number" min="0" max="99999999999999" step="1" inputMode="numeric" onWheel={evitarCambioConRueda} required value={formulario.precio_lista} onChange={cambiar} />
                    {errores.precio_lista && <small>{errores.precio_lista}</small>}
                </label>
                <label>Stock mínimo *<input name="stock_minimo" type="number" min="0" max={formulario.unidad_medida === 'UN' ? '999999999' : '999999999.999'} step={formulario.unidad_medida === 'UN' ? '1' : '0.001'}
                    value={formulario.stock_minimo} required onChange={cambiar} />
                    {errores.stock_minimo && <small>{errores.stock_minimo}</small>}
                </label>
                <label><span>Estado</span><span><input name="activo" type="checkbox" checked={formulario.activo} onChange={cambiar} /> Activo</span>
                    {errores.activo && <small>{errores.activo}</small>}
                </label>
                <div><button disabled={categorias.length === 0 || Boolean(errorCategorias)} type="submit">{guardando ? 'Guardando…' : 'Guardar'}</button>
                    <button type="button" onClick={() => volver()}>Cancelar</button></div>
            </fieldset>
        </form>
        </>}
        {error && <p role="alert">{error}</p>}{ok && <p role="status">{ok}</p>}
        {!soloFormulario && <>
        <h2>Existencias y búsqueda</h2>
        <div className="alpha-filtros">
            <label>Nombre, código interno o barras<input type="search" list="sugerencias-articulos" maxLength={150}
                value={filtros.q} onChange={(evento) => filtrar('q', evento.target.value)} />
                <datalist id="sugerencias-articulos">{datos.registros.map((articulo) =>
                    <option key={articulo.id_articulo} value={articulo.codigo_interno}>{articulo.nombre}</option>)}</datalist>
            </label>
            <label>Categoría<select value={filtros.id_categoria} onChange={(evento) => filtrar('id_categoria', evento.target.value)}>
                <option value="">Todas</option>{categorias.map((categoria) => <option key={categoria.id_categoria} value={categoria.id_categoria}>{categoria.nombre_categoria}</option>)}
            </select></label>
            <label>Estado<select value={filtros.activo} onChange={(evento) => filtrar('activo', evento.target.value)}>
                <option value="">Todos</option><option value="true">Activos</option><option value="false">Inactivos</option>
            </select></label>
            <label>Existencias<select value={filtros.critico} onChange={(evento) => filtrar('critico', evento.target.value)}>
                <option value="">Todas</option><option value="true">En mínimo o bajo mínimo</option>
            </select></label>
        </div>
        {errorListado && <p role="alert">No se pudo cargar el listado: {errorListado}
            <button onClick={() => setVersion((valor) => valor + 1)}>Reintentar</button></p>}
        {cargando ? <p role="status">Cargando…</p> : !errorListado && <>
            <p>{datos.total} artículos encontrados.</p>
            <div className="alpha-tabla"><table>
                <thead><tr>{['Artículo', 'Categoría', 'Ubicación', 'Disponible', 'Mínimo', 'Acciones'].map((titulo) => <th key={titulo} scope="col">
                    {titulo}
                    {titulo === 'Disponible' && <details className="alpha-ayuda-disponible">
                        <summary aria-label="Qué significa disponible">ⓘ</summary>
                        <p>Cantidad en bodega que puedes utilizar; excluye lo asignado a técnicos.</p>
                    </details>}
                </th>)}</tr></thead>
                <tbody>{datos.registros.map((articulo) => <Fragment key={articulo.id_articulo}>
                    <tr>
                        <td><strong>{articulo.nombre}</strong><p>{articulo.codigo_interno}{!articulo.activo && ' · Inactivo'}</p>
                            {articulo.stock_critico && <span className="alpha-critico">Stock bajo o en mínimo</span>}</td>
                        <td>{articulo.nombre_categoria || 'Sin categoría'}</td>
                        <td>{articulo.bodega_sector || '—'}<p>{articulo.ubicacion_bodega || '—'}</p></td>
                        <td>{cantidadConUnidad(articulo.stock_disponible, articulo.unidad_medida)}</td>
                        <td>{cantidadConUnidad(articulo.stock_minimo, articulo.unidad_medida)}</td>
                        <td><button type="button" disabled={guardando} onClick={() => navigate(`/inventario/articulos/${articulo.id_articulo}/movimientos`)}>Movimientos</button>
                            <button type="button" disabled={guardando} onClick={() => editar(articulo)}>Editar</button>
                            <button type="button" aria-expanded={detalleAbierto === articulo.id_articulo} aria-controls={`detalle-articulo-${articulo.id_articulo}`}
                                onClick={() => setDetalleAbierto(detalleAbierto === articulo.id_articulo ? null : articulo.id_articulo)}>
                                {detalleAbierto === articulo.id_articulo ? 'Ocultar detalle' : 'Ver detalle'}
                            </button></td>
                    </tr>
                    {detalleAbierto === articulo.id_articulo && <tr id={`detalle-articulo-${articulo.id_articulo}`}>
                        <td colSpan={6}>
                            <dl className="alpha-articulo-detalle" aria-label={`Detalle de ${articulo.nombre}`}>
                                <div><dt>Descripción</dt><dd>{articulo.descripcion || 'Sin descripción'}</dd></div>
                                <div><dt>Código de barras</dt><dd>{articulo.codigo_barras || '—'}</dd></div>
                                <div><dt>Unidad de medida</dt><dd>{unidades.find(([codigo]) => codigo === articulo.unidad_medida)?.[1] || articulo.unidad_medida}</dd></div>
                                <div><dt>Stock actual</dt><dd>{cantidadConUnidad(articulo.stock_actual, articulo.unidad_medida)}</dd></div>
                                <div><dt>Stock comprometido</dt><dd>{cantidadConUnidad(articulo.stock_comprometido, articulo.unidad_medida)}</dd></div>
                                <div><dt>Costo PMP (CLP)</dt><dd>{pesos(articulo.precio_pmp)}</dd></div>
                                <div><dt>Último costo de compra (CLP)</dt><dd>{articulo.ultimo_costo_compra == null ? 'Sin compras registradas' : pesos(articulo.ultimo_costo_compra)}</dd></div>
                                <div><dt>Precio de lista (CLP)</dt><dd>{pesos(articulo.precio_lista)}</dd></div>
                                <div><dt>Actualización del precio de lista</dt><dd>{articulo.fecha_actualizacion_precio ? new Date(articulo.fecha_actualizacion_precio).toLocaleString('es-CL', { timeZone: 'America/Santiago' }) : '—'}</dd></div>
                                <div><dt>Estado</dt><dd>{articulo.activo ? 'Activo' : 'Inactivo'}</dd></div>
                            </dl>
                        </td>
                    </tr>}
                </Fragment>)}</tbody>
            </table></div>
            {datos.registros.length === 0 && <p>No hay artículos para estos filtros.</p>}
            <nav aria-label="Paginación"><button disabled={pagina <= 1} onClick={() => {
                setCargando(true);
                setPagina((valor) => valor - 1);
            }}>Anterior</button>
                <span>Página {pagina}</span><button disabled={pagina * datos.limite >= datos.total} onClick={() => {
                    setCargando(true);
                    setPagina((valor) => valor + 1);
                }}>Siguiente</button>
            </nav>
        </>}
        </>}
    </section>;
}
