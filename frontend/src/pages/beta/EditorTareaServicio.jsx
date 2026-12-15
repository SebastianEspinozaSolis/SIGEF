import { useAuth } from '../../context/AuthContext';
import { ROLES } from '../../roles';
/*
 * Formulario de una tarea de servicio: mantiene su nombre, precio y puntos de checklist.
 * La tarea conserva su categoría. Sus puntos se usan como base al trabajar en terreno; las respuestas de cada hoja se guardan aparte.
 */

import '../alpha/alpha.css';
import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../api/cliente';
import useRegistro from '../../hooks/useRegistro';
import ErrorCarga from '../../components/ErrorCarga';
import { evitarCambioConRueda } from '../../utils/importes';

function Formulario({ registro, categoriaInicial, regreso }) {
    const navigate = useNavigate();
    const { usuario } = useAuth();
    const soloChecklist = usuario.rol === ROLES.SUPERVISOR;
    const gestionaChecklist = usuario.rol !== ROLES.ADMINISTRACION;
    const [ficha, setFicha] = useState(registro || { id_categoria_servicio: categoriaInicial || '', nombre_tarea: '', precio_neto: '', activo: true });
    const [error, setError] = useState(null);
    const [guardando, setGuardando] = useState(false);
    const cambiar = (campo, valor) => setFicha(actual => ({ ...actual, [campo]: valor }));
    async function guardar(evento) {
        evento.preventDefault();
        setGuardando(true);
        setError(null);
        try {
            const { id_categoria_servicio, nombre_tarea, precio_neto, activo } = ficha;
            await api(`/api/tareas-servicio${registro ? `/${registro.id_tarea}${soloChecklist ? '/checklist' : ''}` : ''}`, { method: registro ? 'PUT' : 'POST', body: soloChecklist ? { items: ficha.items || [] } : { id_categoria_servicio, nombre_tarea, precio_neto, activo, ...(gestionaChecklist ? { items: ficha.items || [] } : {}) } });
            navigate(regreso);
        } catch (errorOperacion) {
            setError(errorOperacion);
        }
        finally {
            setGuardando(false);
        }
    }
    return <form onSubmit={guardar}><fieldset className="alpha-tarea-formulario" disabled={guardando}>
        <fieldset className="alpha-campos"><legend>{soloChecklist ? 'Tarea de servicio' : 'Datos de la tarea'}</legend>
        {!soloChecklist && <>
        <label className="alpha-ejecutivos">Nombre de la tarea * <input required maxLength={150} value={ficha.nombre_tarea} onChange={evento => cambiar('nombre_tarea', evento.target.value)} /></label>
        <label>Precio neto sugerido (CLP) * <input required type="number" min="0" max="99999999999999" step="1" inputMode="numeric" onWheel={evitarCambioConRueda} value={ficha.precio_neto} onChange={evento => cambiar('precio_neto', evento.target.value)} /></label>
        <label>Estado <select value={String(ficha.activo)} onChange={evento => cambiar('activo', evento.target.value === 'true')}><option value="true">Activo</option><option value="false">Inactivo</option></select></label>
        </>}
        {soloChecklist && <p className="alpha-ejecutivos"><strong>{ficha.nombre_tarea}</strong><br />Solo se modifican sus comprobaciones técnicas.</p>}
        </fieldset>
        {gestionaChecklist && <fieldset className="alpha-ejecutivos alpha-tarea-checklist"><legend>Comprobaciones de la tarea</legend>
            <p className="alpha-tarea-ayuda">Puntos que el técnico revisará en la hoja de servicio.</p>
            {!(ficha.items || []).length && <p>Aún no hay comprobaciones. Puedes añadirlas con el botón de abajo.</p>}
            {(ficha.items || []).map((item,itemChecklist)=><div className="alpha-tarea-item" key={item.id_item || `nuevo-${itemChecklist}`}>
                <label>Comprobación {itemChecklist+1}<input required maxLength={255} value={item.pregunta} onChange={evento=>cambiar('items',ficha.items.map((it,j)=>itemChecklist===j?{...it,pregunta:evento.target.value}:it))} /></label>
                <button type="button" aria-label={`Quitar comprobación ${itemChecklist+1}`} onClick={()=>cambiar('items',ficha.items.filter((_,j)=>itemChecklist!==j))}><i className="bi bi-trash" aria-hidden="true" /> Quitar</button>
            </div>)}
            <button type="button" disabled={(ficha.items || []).length>=100} onClick={()=>cambiar('items',[...(ficha.items || []),{pregunta:''}])}><i className="bi bi-plus-lg" aria-hidden="true" /> Agregar comprobación</button>
        </fieldset>}
        <div className="alpha-tarea-acciones alpha-ejecutivos">
            <button type="submit">{guardando ? 'Guardando…' : soloChecklist ? 'Guardar checklist' : registro ? 'Guardar cambios' : 'Crear tarea'}</button>
            <button type="button" onClick={() => navigate(regreso)}>Cancelar</button>
        </div>
    </fieldset>{error && <div role="alert"><p>{error.message}</p>{Object.entries(error.errores || {}).map(([campo, mensaje]) => <p key={campo}>{mensaje}</p>)}</div>}</form>;
}

export default function EditorTareaServicio() {
    const { id } = useParams();
    const [parametros] = useSearchParams();
    const categoria = parametros.get('categoria');
    const nombre = parametros.get('nombre');
    const regreso = categoria ? `/servicios/tareas?${new URLSearchParams({categoria,...(nombre ? {nombre} : {})})}` : '/servicios/categorias';
    const { datos, error, cargando, recargar } = useRegistro(id ? `/api/tareas-servicio/${id}` : null);
    // Las tareas nuevas siempre parten de la categoría elegida en el catálogo.
    if (!id && (!/^[1-9]\d*$/.test(categoria || '') || !Number.isSafeInteger(Number(categoria)))) return <Navigate to="/servicios/categorias" replace />;
    if (cargando) return <p role="status">Cargando tarea…</p>;
    if (error) return <ErrorCarga error={error} noEncontrado="Tarea no encontrada" volver={regreso} reintentar={recargar} />;
    return <section className="alpha alpha-tarea"><p><Link className="boton" to={regreso}><i className="bi bi-arrow-left" aria-hidden="true" /> {categoria ? 'Volver a tareas' : 'Volver a categorías de servicio'}</Link></p>
        <header className="encabezado-pagina"><h1>{id ? 'Editar tarea de servicio' : 'Nueva tarea de servicio'}</h1></header>
        {(datos?.nombre_servicio || nombre) && <p className="alpha-tarea-categoria">Categoría de servicio: <strong>{datos?.nombre_servicio || nombre}</strong></p>}
        {(!id || datos) && <Formulario key={`${id || 'nuevo'}-${categoria || ''}`} registro={datos} categoriaInicial={categoria} regreso={regreso} />}
    </section>;
}
