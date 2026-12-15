/*
 * Creación y edición de propuestas para un cliente: reúne categoría, tareas, cantidades y precios.
 * Permite preparar el detalle y revisar su importe. Las cantidades representan unidades de cada tarea; cada unidad tendrá su hoja en terreno.
 */

import { evitarCambioConRueda, pesos } from '../../utils/importes';
import '../alpha/alpha.css';
import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../api/cliente';
import useRegistro from '../../hooks/useRegistro';
import ErrorCarga from '../../components/ErrorCarga';
import SelectorPaginado from '../../components/SelectorPaginado';
import useListado from '../../hooks/useListado';
import Paginacion from '../../components/Paginacion';
import { useAuth } from '../../context/AuthContext';
import { ROLES } from '../../roles';

// Redondea cada línea a pesos sin introducir decimales de coma flotante.
function subtotalLinea(detalle) {
    const cantidad = String(detalle.cantidad || '0');
    const precio = String(detalle.precio_neto_unitario || '0');
    if (!/^\d+(?:\.\d{1,3})?$/.test(cantidad) || !/^\d+(?:\.0+)?$/.test(precio)) return 0n;
    const [entero, fraccion = ''] = cantidad.split('.');
    return (BigInt(entero + fraccion.padEnd(3, '0')) * BigInt(precio.split('.')[0]) + 500n) / 1000n;
}

function TotalesPresupuesto({ subtotal, iva }) {
    return <section className="alpha-panel-totales"><h2>Totales del presupuesto</h2><dl className="alpha-totales">
        <div><dt>Subtotal neto</dt><dd>{pesos(subtotal)} CLP</dd></div>
        <div><dt>IVA (19 %)</dt><dd>{pesos(iva)} CLP</dd></div>
        <div className="presupuesto-total"><dt>Total</dt><dd>{pesos(subtotal + iva)} CLP</dd></div>
    </dl></section>;
}

function TareasDisponibles({ categoria, detalles, agregar, alCreando }) {
    const [nueva, setNueva] = useState(false);
    const [nombre, setNombre] = useState('');
    const [precio, setPrecio] = useState('');
    const [errorNueva, setErrorNueva] = useState('');
    const [creando, setCreando] = useState(false);
    const envioEnCurso = useRef(false);
    const { datos, error, cargando, recargar, q: busquedaActual, buscar, pagina, setPagina } = useListado(`/api/tareas-servicio?id_categoria_servicio=${categoria}&activo=true`);
    function cerrarNueva() {
        setNueva(false);
        setNombre('');
        setPrecio('');
        setErrorNueva('');
    }
    async function crearTarea() {
        if (envioEnCurso.current) return;
        if (!nombre.trim()) {
            setErrorNueva('Ingresa el nombre de la tarea.');
            return;
        }
        if (!/^\d{1,14}$/.test(precio)) {
            setErrorNueva('Ingresa un precio neto entero, igual o mayor que cero.');
            return;
        }
        envioEnCurso.current = true;
        setCreando(true);
        alCreando(true);
        setErrorNueva('');
        try {
            const tarea = await api('/api/tareas-servicio', {method:'POST', body:{
                id_categoria_servicio:categoria, nombre_tarea:nombre.trim(), precio_neto:precio, activo:true,
            }});
            agregar(tarea);
            recargar();
            cerrarNueva();
        } catch (errorOperacion) {
            setErrorNueva(errorOperacion.message);
        }
        finally {
            envioEnCurso.current = false;
            setCreando(false);
            alCreando(false);
        }
    }
    return <fieldset className="alpha-campos alpha-presupuesto-catalogo"><legend>Agregar tareas</legend>
        <label>Buscar tarea <input type="search" maxLength={150} value={busquedaActual} onChange={evento => buscar(evento.target.value)} /></label>
        <button type="button" aria-expanded={nueva} aria-controls="nueva-tarea-presupuesto" disabled={nueva} onClick={() => setNueva(true)}>Nueva tarea</button>
        {nueva && <fieldset id="nueva-tarea-presupuesto" className="alpha-ejecutivos" disabled={creando}
            onKeyDown={evento => {
                if (evento.key === 'Enter' && evento.target.tagName === 'INPUT') {
                evento.preventDefault();
                crearTarea();
            }
            }}>
            <legend>Nueva tarea</legend>
            <p>Se guardará en el catálogo de esta categoría y se agregará al presupuesto.</p>
            <div className="alpha-campos">
                <label>Nombre de la tarea * <input id="nombre-nueva-tarea" aria-required="true" maxLength={150} value={nombre} onChange={evento => setNombre(evento.target.value)} /></label>
                <label>Precio neto (CLP) * <input id="precio-nueva-tarea" aria-required="true" type="number" min="0" max="99999999999999" step="1" inputMode="numeric" onWheel={evitarCambioConRueda} value={precio} onChange={evento => setPrecio(evento.target.value)} /></label>
            </div>
            {errorNueva && <p role="alert">{errorNueva}</p>}
            <button type="button" onClick={crearTarea}>{creando ? 'Guardando...' : 'Guardar y agregar'}</button>
            <button type="button" onClick={cerrarNueva}>Cancelar</button>
        </fieldset>}
        {cargando && <p role="status">Cargando tareas…</p>}
        {error && <p role="alert">{error.message} <button type="button" onClick={recargar}>Reintentar</button></p>}
        {datos && <><div className="alpha-tabla"><table><thead><tr><th>Tarea</th><th>Precio neto (CLP)</th><th>Acción</th></tr></thead>
            <tbody>{datos.registros.map(tareaCatalogo => {
                const usada = detalles.some(datosRegistro => String(datosRegistro.id_tarea) === String(tareaCatalogo.id_tarea));
                return <tr key={tareaCatalogo.id_tarea}><td>{tareaCatalogo.nombre_tarea}</td><td>{pesos(tareaCatalogo.precio_neto)}</td><td><button type="button" disabled={usada} onClick={() => agregar(tareaCatalogo)}>{usada ? 'Agregada' : 'Agregar'}</button></td></tr>;
            })}</tbody></table></div>
            {!datos.total && <p>No hay tareas activas en esta categoría.</p>}
            <Paginacion pagina={pagina} limite={datos.limite} total={datos.total} setPagina={setPagina} />
        </>}
    </fieldset>;
}

function Formulario({ registro, clienteInicial, nombreClienteInicial }) {
    const navigate = useNavigate();
    const { usuario } = useAuth();
    const gestionaObras = [ROLES.ADMIN, ROLES.SUPERVISOR].includes(usuario.rol);
    const [cliente, setCliente] = useState(String(registro?.id_cliente || clienteInicial || ''));
    const [categoria, setCategoria] = useState(String(registro?.id_categoria_servicio || ''));
    const [detalles, setDetalles] = useState(registro?.detalles || []);
    const [error, setError] = useState(null);
    const [guardando, setGuardando] = useState(false);
    const [creandoTarea, setCreandoTarea] = useState(false);
    const editable = usuario.rol !== ROLES.SUPERVISOR && (!registro || registro.estado === 'Pendiente');
    const modificado = Boolean(registro && (cliente !== String(registro.id_cliente)
        || categoria !== String(registro.id_categoria_servicio) || JSON.stringify(detalles) !== JSON.stringify(registro.detalles)));
    const subtotal = detalles.reduce((total, datosRegistro) => total + subtotalLinea(datosRegistro), 0n);
    const iva = (subtotal * 19n + 50n) / 100n;

    function cambiarCategoria(valor) {
        if (valor === categoria) return;
        if (detalles.length && !window.confirm('Cambiar la categoría quitará las tareas seleccionadas. ¿Continuar?')) return;
        setCategoria(valor);
        setDetalles([]);
    }

    function cambiarDetalle(indice, campo, valor) {
        setDetalles(actuales => actuales.map((datosRegistro, i) => i === indice ? { ...datosRegistro, [campo]: valor } : datosRegistro));
    }

    async function guardar(evento) {
        evento.preventDefault();
        if (creandoTarea || guardando || (registro && !modificado)) return;
        setGuardando(true);
        setError(null);
        try {
            const r = await api(`/api/presupuestos${registro ? `/${registro.id_presupuesto}` : ''}`, {
                method: registro ? 'PUT' : 'POST', body: { id_cliente: cliente, id_categoria_servicio: categoria, detalles: detalles.map(({ id_tarea, descripcion, cantidad, precio_neto_unitario }) => ({ id_tarea, descripcion, cantidad, precio_neto_unitario })) },
            });
            navigate(registro ? '/presupuestos' : `/presupuestos/${r.id_presupuesto}`, { replace: true, state: { mensaje: 'Presupuesto guardado correctamente.' } });
        } catch (errorOperacion) {
            setError(errorOperacion);
        }
        finally {
            setGuardando(false);
        }
    }

    async function decidir(estado) {
        if (!window.confirm(`¿Marcar este presupuesto como ${estado}? Después no podrá editarse.`)) return;
        setGuardando(true);
        setError(null);
        try {
            await api(`/api/presupuestos/${registro.id_presupuesto}/estado`, { method: 'PATCH', body: { estado } });
            navigate('/presupuestos');
        } catch (errorOperacion) {
            setError(errorOperacion);
        }
        finally {
            setGuardando(false);
        }
    }

    if (!editable) return <>
        <dl className="presupuesto-datos">
            <div><dt>Cliente</dt><dd>{registro?.razon_social || '—'}</dd></div>
            <div><dt>Servicio</dt><dd>{registro?.nombre_servicio || '—'}</dd></div>
            <div><dt>Estado</dt><dd>{registro?.estado}</dd></div>
            <div><dt>Origen</dt><dd>{registro?.origen || '—'}</dd></div>
            <div><dt>Fecha de emisión</dt><dd>{registro?.fecha_emision ? new Date(registro.fecha_emision).toLocaleDateString('es-CL', { timeZone: 'America/Santiago' }) : '—'}</dd></div>
        </dl>
        <h2>Tareas contratadas</h2>
        <div className="alpha-tabla"><table><thead><tr><th>Tarea</th><th>Cantidad</th><th>Precio neto unitario (CLP)</th><th>Subtotal neto (CLP)</th></tr></thead>
            <tbody>{detalles.map(datosRegistro => <tr key={datosRegistro.id_tarea}><td>{datosRegistro.descripcion}</td><td>{Number(datosRegistro.cantidad)}</td><td>{pesos(datosRegistro.precio_neto_unitario)}</td><td>{pesos(subtotalLinea(datosRegistro))}</td></tr>)}</tbody></table></div>
        <TotalesPresupuesto subtotal={subtotal} iva={iva} />
        {gestionaObras && registro?.estado === 'Aprobado' && <p>{registro.id_obra
            ? <Link className="boton-principal" to={`/obras/${registro.id_obra}`}>Ver obra</Link>
            : <Link className="boton-principal" to={`/obras/nuevo?presupuesto=${registro.id_presupuesto}`}>Crear obra con este presupuesto</Link>}</p>}
    </>;
    return <>
        {registro && <dl className="presupuesto-datos">
            <div><dt>Estado</dt><dd>{registro.estado}</dd></div><div><dt>Origen</dt><dd>{registro.origen}</dd></div>
            <div><dt>Fecha de emisión</dt><dd>{new Date(registro.fecha_emision).toLocaleString('es-CL', { timeZone: 'America/Santiago' })}</dd></div>
        </dl>}
        <form onSubmit={guardar}><fieldset className="alpha-presupuesto-formulario" disabled={guardando || creandoTarea || !editable}>
            <fieldset className="alpha-campos"><legend>Cliente y servicio</legend>
            <SelectorPaginado compacto etiqueta="Cliente" ruta="/api/presupuestos/clientes" valor={cliente} seleccionado={registro?.razon_social || nombreClienteInicial}
                alCambiar={setCliente} campoId="id_cliente" nombre={campo => `${campo.razon_social} — ${campo.rut_cliente}`} />
                <SelectorPaginado compacto etiqueta="Categoría de servicio" ruta="/api/categorias-servicio" valor={categoria} seleccionado={registro?.nombre_servicio}
                    alCambiar={cambiarCategoria} campoId="id_categoria_servicio" nombre={campo => campo.nombre_servicio} />
            </fieldset>
                {editable && categoria && <TareasDisponibles key={categoria} categoria={categoria} detalles={detalles} alCreando={setCreandoTarea} agregar={tareaCatalogo => setDetalles(actuales => actuales.some(datosRegistro => String(datosRegistro.id_tarea) === String(tareaCatalogo.id_tarea)) ? actuales : [...actuales, { id_tarea: tareaCatalogo.id_tarea, descripcion: tareaCatalogo.nombre_tarea, cantidad: '1', precio_neto_unitario: String(Number(tareaCatalogo.precio_neto)) }])} />}
            <div className="alpha-campos">
                <h2 className="alpha-ejecutivos">Tareas del presupuesto</h2>
                {!detalles.length && <p>Agrega al menos una tarea.</p>}
                {detalles.map((datosRegistro, itemChecklist) => <fieldset className="alpha-ejecutivos" key={datosRegistro.id_tarea}><legend>Tarea {itemChecklist + 1}</legend><div className="alpha-campos">
                    <label>Descripción * <input required maxLength={255} value={datosRegistro.descripcion} onChange={evento => cambiarDetalle(itemChecklist, 'descripcion', evento.target.value)} /></label>
                    <label>Cantidad * <input required type="number" min="1" max="100" step="1" inputMode="numeric" value={Number.isInteger(Number(datosRegistro.cantidad)) ? String(Number(datosRegistro.cantidad)) : datosRegistro.cantidad} onChange={evento => cambiarDetalle(itemChecklist, 'cantidad', evento.target.value)} /></label>
                    <label>Precio neto unitario (CLP) * <input required type="number" min="0" max="999999999999" step="1" inputMode="numeric" onWheel={evitarCambioConRueda} value={datosRegistro.precio_neto_unitario} onChange={evento => cambiarDetalle(itemChecklist, 'precio_neto_unitario', evento.target.value)} /></label>
                    <dl className="alpha-presupuesto-subtotal alpha-ejecutivos"><div><dt>Subtotal neto</dt><dd>{pesos(subtotalLinea(datosRegistro))} CLP</dd></div></dl>
                    {editable && <button type="button" onClick={() => setDetalles(actuales => actuales.filter((_, indice) => indice !== itemChecklist))}>Quitar tarea</button>}
                </div></fieldset>)}
                <TotalesPresupuesto subtotal={subtotal} iva={iva} />
            {editable && <button type="submit" disabled={!detalles.length || Boolean(registro && !modificado)}>{guardando ? 'Guardando…' : registro ? modificado ? 'Guardar cambios' : 'Sin cambios pendientes' : 'Guardar presupuesto'}</button>}
            </div>
        </fieldset></form>
        {modificado && <p>Guarda los cambios antes de aprobar o rechazar.</p>}
        {editable && registro?.estado === 'Pendiente' && <section className="presupuesto-decision"><h2>Decisión del presupuesto</h2><p>La decisión se aplica a la versión guardada y cierra su edición.</p><button disabled={guardando || creandoTarea || modificado} onClick={() => decidir('Aprobado')}>Aprobar</button> <button disabled={guardando || creandoTarea || modificado} onClick={() => decidir('Rechazado')}>Rechazar</button></section>}
        {gestionaObras && registro?.estado === 'Aprobado' && <p>{registro.id_obra
            ? <Link className="boton" to={`/obras/${registro.id_obra}`}>Ver obra</Link>
            : <Link className="boton" to={`/obras/nuevo?presupuesto=${registro.id_presupuesto}`}>Crear obra con este presupuesto</Link>}</p>}
        {error && <div role="alert"><p>{error.message}</p>{Object.entries(error.errores || {}).map(([campo, mensaje]) => <p key={campo}>{mensaje}</p>)}</div>}
    </>;
}

export default function EditorPresupuesto() {
    const { id } = useParams();
    const ubicacion = useLocation();
    const [parametros] = useSearchParams();
    // El cliente del listado solo preselecciona presupuestos nuevos; nunca reemplaza el de uno existente.
    const entrada = parametros.get('id_cliente') || '';
    const clienteInicial = !id && /^[1-9]\d*$/.test(entrada) && Number.isSafeInteger(Number(entrada)) ? entrada : '';
    const nombreClienteInicial = clienteInicial ? parametros.get('cliente') || `Cliente #${clienteInicial}` : '';
    const filtro = clienteInicial ? `?${new URLSearchParams({ id_cliente: clienteInicial, cliente: nombreClienteInicial })}` : '';
    const { datos, error, cargando, recargar } = useRegistro(id ? `/api/presupuestos/${id}` : null);
    if (cargando) return <p role="status">Cargando presupuesto…</p>;
    if (error) return <ErrorCarga error={error} noEncontrado="Presupuesto no encontrado" volver="/presupuestos" reintentar={recargar} />;
    return <section className="alpha alpha-presupuesto">
        <p><Link className="boton" to={`/presupuestos${filtro}`}>Volver a presupuestos</Link></p>
        <header className="encabezado-pagina"><h1>{id ? `Presupuesto #${id}` : 'Nuevo presupuesto'}</h1></header>
        {ubicacion.state?.mensaje && <p role="status">{ubicacion.state.mensaje}</p>}
        {(!id || datos) && <Formulario key={id || `nuevo-${clienteInicial}`} registro={datos} clienteInicial={clienteInicial} nombreClienteInicial={nombreClienteInicial} />}
    </section>;
}
