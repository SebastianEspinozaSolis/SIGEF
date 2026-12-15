/*
 * Formulario de una obra: utiliza un presupuesto aprobado y permite asignar el técnico responsable.
 * Cliente y categoría provienen del presupuesto. Conserva esa relación al cambiar la presentación del formulario.
 */

import { pesos } from '../../utils/importes';
import '../alpha/alpha.css';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../api/cliente';
import useRegistro from '../../hooks/useRegistro';
import ErrorCarga from '../../components/ErrorCarga';
import SelectorPaginado from '../../components/SelectorPaginado';

function Formulario({ registro, presupuestoInicial, tecnicoInicial, nombreTecnicoInicial }) {
    const navigate = useNavigate();
    const [ficha, setFicha] = useState({ nombre_obra: registro?.nombre_obra || '',
        id_presupuesto: String(registro?.id_presupuesto || presupuestoInicial || ''),
        id_tecnico: String(registro?.id_tecnico || tecnicoInicial || ''), sin_materiales: registro?.sin_materiales || false });
    const [error, setError] = useState(null);
    const [guardando, setGuardando] = useState(false);
    const presupuesto = useRegistro(ficha.id_presupuesto ? `/api/presupuestos/${encodeURIComponent(ficha.id_presupuesto)}` : null);
    const categoriaPresupuesto = presupuesto.datos?.id_categoria_servicio;
    const cambiar = (campo, valor) => setFicha(actual => ({ ...actual, [campo]: valor }));
    async function guardar(evento) {
        evento.preventDefault();
        setGuardando(true);
        setError(null);
        try {
            const r = await api(`/api/obras${registro ? `/${registro.id_obra}` : ''}`, { method: registro ? 'PUT' : 'POST', body: ficha });
            navigate(`/obras/${r.id_obra}`);
        } catch (errorOperacion) {
            setError(errorOperacion);
        }
        finally {
            setGuardando(false);
        }
    }
    return <form onSubmit={guardar}><fieldset className="alpha-campos" disabled={guardando || Boolean(registro && !['En proceso', 'Suspendida'].includes(registro.estado))}>
        <legend>Datos de la obra</legend>
        <SelectorPaginado compacto etiqueta="Presupuesto aprobado" ruta={`/api/presupuestos?estado=Aprobado${registro ? '' : '&sin_obra=true'}`} disabled={Boolean(registro)}
            valor={ficha.id_presupuesto} seleccionado={presupuesto.datos ? `#${presupuesto.datos.id_presupuesto} — ${presupuesto.datos.razon_social}` : undefined}
            alCambiar={valorActual => cambiar('id_presupuesto', valorActual)} campoId="id_presupuesto" nombre={p => `#${p.id_presupuesto} — ${p.razon_social}`} />
        {presupuesto.cargando && <p role="status">Consultando presupuesto…</p>}
        {presupuesto.error && <p role="alert">{presupuesto.error.message} <button type="button" onClick={presupuesto.recargar}>Reintentar</button></p>}
        {presupuesto.datos && <p>Cliente: {presupuesto.datos.razon_social} — {presupuesto.datos.rut_cliente} · Monto acordado: {pesos(presupuesto.datos.monto_total)} CLP{categoriaPresupuesto && <> · Categoría: {presupuesto.datos.nombre_servicio}</>}</p>}
        {presupuesto.datos && !categoriaPresupuesto && <p role="alert">Asigna una categoría al presupuesto antes de crear o editar su obra.</p>}
        {/* Las descripciones acordadas orientan el nombre sin mostrar precios de las tareas. */}
        {presupuesto.datos && <section className="alpha-tareas-presupuesto" aria-label="Tareas del presupuesto">
            <h2>Tareas del presupuesto</h2>
            {presupuesto.datos.detalles?.length ? <ul>{presupuesto.datos.detalles.map(tarea =>
                <li key={tarea.id_detalle_presupuesto}>{tarea.descripcion} — {Number(tarea.cantidad)} {Number(tarea.cantidad) === 1 ? 'unidad' : 'unidades'}</li>
            )}</ul> : <p>Este presupuesto no tiene tareas registradas.</p>}
        </section>}
        <label>Nombre de la obra * <input required maxLength={150} value={ficha.nombre_obra} onChange={evento => cambiar('nombre_obra', evento.target.value)} /></label>
        <SelectorPaginado compacto etiqueta="Técnico responsable" ruta="/api/obras/tecnicos" valor={ficha.id_tecnico} seleccionado={registro?.tecnico || nombreTecnicoInicial}
            alCambiar={valorActual => cambiar('id_tecnico', valorActual)} campoId="id_usuario" nombre={tareaCatalogo => `${tareaCatalogo.nombres} ${tareaCatalogo.apellidos}`} />
        {registro && ficha.id_tecnico !== String(registro.id_tecnico) && <p role="status">Al guardar, el nuevo técnico podrá continuar los borradores con sus avances y consumos registrados. Las hojas completadas conservan su autor. Los materiales asignados no se transfieren.</p>}
        <label className={`alpha-obra-materiales-opcion ${ficha.sin_materiales ? 'seleccionada' : ''}`}>
            <input type="checkbox" checked={ficha.sin_materiales} onChange={evento => cambiar('sin_materiales', evento.target.checked)} />
            <span><strong>Obra sin materiales</strong><small>Esta obra no requiere entrega ni consumo de materiales.</small></span>
        </label>
        <button type="submit" disabled={presupuesto.cargando || Boolean(presupuesto.error) || !categoriaPresupuesto}>{guardando ? 'Guardando…' : 'Guardar obra'}</button>
    </fieldset>
        {error && <div role="alert"><p>{error.message}</p>{Object.entries(error.errores || {}).map(([campo, mensaje]) => <p key={campo}>{mensaje}</p>)}</div>}
    </form>;
}

export default function EditorObra() {
    const { id } = useParams();
    const [busqueda] = useSearchParams();
    // El filtro orienta solo las obras nuevas; nunca reemplaza al técnico al editar.
    const entradaTecnico = busqueda.get('id_tecnico') || '';
    const tecnicoInicial = !id && /^[1-9]\d*$/.test(entradaTecnico) && Number.isSafeInteger(Number(entradaTecnico)) ? entradaTecnico : '';
    const nombreTecnicoInicial = tecnicoInicial ? busqueda.get('tecnico') || `Técnico #${tecnicoInicial}` : '';
    const { datos, error, cargando, recargar } = useRegistro(id ? `/api/obras/${id}` : null);
    if (cargando) return <p role="status">Cargando obra…</p>;
    if (error) return <ErrorCarga error={error} noEncontrado="Obra no encontrada" volver="/obras" reintentar={recargar} />;
    return <section className="alpha"><h1>{id ? `Editar obra: ${datos?.nombre_obra}` : 'Nueva obra'}</h1>
        <p><Link className="boton" to="/obras">Volver a obras</Link> · <Link className="boton" to="/servicios/categorias">Categorías de servicio</Link></p>
        {(!id || datos) && <Formulario key={id || `nuevo-${tecnicoInicial}`} registro={datos} presupuestoInicial={busqueda.get('presupuesto')} tecnicoInicial={tecnicoInicial} nombreTecnicoInicial={nombreTecnicoInicial} />}
    </section>;
}
