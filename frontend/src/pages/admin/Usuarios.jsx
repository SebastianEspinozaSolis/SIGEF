/*
 * Listado paginado de usuarios: busca identificación, filtra rol/estado y permite gestionar la baja.
 * La creación tiene un formulario separado; este listado consulta la API y permite reintentar si falla la carga.
 */

import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../../api/cliente';
import { useAuth } from '../../context/AuthContext';
import useListado from '../../hooks/useListado';
import Paginacion from '../../components/Paginacion';
import { ROLES } from '../../roles';
import '../alpha/alpha.css';

// Listado de usuarios y acciones de estado existentes.

export default function Usuarios() {
    const { usuario } = useAuth();
    const location = useLocation();
    const [cambiandoEstado, setCambiandoEstado] = useState(null);
    const [estado,setEstado]=useState('');
    const [rol,setRol]=useState('');
    const {datos,cargando,error:errorListado,recargar,q: busquedaActual,buscar,pagina,setPagina}=useListado(`/api/usuarios?${new URLSearchParams({estado,rol})}`);
    const usuarios=datos?.registros || [];
    const [error, setError] = useState('');
    const [ok, setOk] = useState(location.state?.mensaje || '');
    const [paraAnonimizar,setParaAnonimizar]=useState(null);
    const [confirmacion,setConfirmacion]=useState('');

    // Permite cambiar el estado de un usuario (Activo/Inactivo) mediante un PATCH a la API
    async function cambiarEstado(u) {
        setError('');
        setOk('');
        setCambiandoEstado(u.id_usuario);
        try {
            await api(`/api/usuarios/${u.id_usuario}/estado`, {
                method: 'PATCH', body: { estado: u.estado === 'Activo' ? 'Inactivo' : 'Activo' },
            });
            setPagina(1);
            recargar();
            setOk('Estado actualizado');
        } catch (errorOperacion) {
            setError(errorOperacion.message);
        } finally {
            setCambiandoEstado(null);
        }
    }

    // La baja definitiva se confirma por separado para evitar una seleccion accidental.
    async function anonimizar(evento) {
        evento.preventDefault();
        if(cambiandoEstado!==null || !paraAnonimizar || confirmacion!=='ANONIMIZAR')return;
        setCambiandoEstado(paraAnonimizar.id_usuario);
        setError('');
        setOk('');
        try {
            await api(`/api/usuarios/${paraAnonimizar.id_usuario}/anonimizar`,{method:'POST',body:{confirmacion}});
            setPagina(1);
            recargar();
            setParaAnonimizar(null);
            setConfirmacion('');
            setOk('Usuario anonimizado. Su historial conserva el identificador interno.');
        }catch(errorOperacion){
            setError(errorOperacion.message);
        }finally{
            setCambiandoEstado(null);
        }
    }

    return (
        <section className="alpha">
            <header className="encabezado-pagina">
                <h1>Usuarios</h1>
                <Link className="boton-principal" to="/admin/usuarios/nuevo"><i className="bi bi-plus-lg" aria-hidden="true" /> Crear usuario</Link>
            </header>

            <fieldset className="alpha-campos" disabled={cambiandoEstado!==null || paraAnonimizar!==null}>
                <legend>Buscar usuarios</legend>
                <label>Nombre, apellidos, RUT o correo<input type="search" maxLength={150} value={busquedaActual} onChange={evento=>buscar(evento.target.value)} /></label>
                <label>Rol<select value={rol} onChange={evento=>{
                    setRol(evento.target.value);
                    setPagina(1);
                }}>
                    <option value="">Todos los roles</option>{Object.values(ROLES).map(registro=><option key={registro} value={registro}>{registro}</option>)}
                </select></label>
                <label>Estado<select value={estado} onChange={evento=>{
                    setEstado(evento.target.value);
                    setPagina(1);
                }}>
                    <option value="">Todos los estados</option>{['Activo','Inactivo','Anonimizado'].map(estadoDisponible=><option key={estadoDisponible} value={estadoDisponible}>{estadoDisponible}</option>)}
                </select></label>
            </fieldset>

            {error && <p role="alert">{error}</p>}
            {ok && <p role="status">{ok}</p>}
            {errorListado && <p role="alert">No se pudo cargar el listado: {errorListado.message}
                <button type="button" onClick={recargar}>Reintentar</button>
            </p>}
            {cargando && <p role="status">Cargando usuarios…</p>}

            {paraAnonimizar && <section aria-labelledby="titulo-anonimizar">
                <h3 id="titulo-anonimizar">Anonimizar a {paraAnonimizar.nombres} {paraAnonimizar.apellidos}</h3>
                <p>Esta acción es irreversible. Se retirarán su RUT, nombre, apellidos y correo de la cuenta y de las auditorías de su ficha. El historial conservará su identificador interno.</p>
                <p>Primero deben resolverse sus obras activas y materiales asignados. No podrá reactivarse esta cuenta; si vuelve a la empresa, deberás crear otra.</p>
                <form onSubmit={anonimizar}>
                    <label htmlFor="confirmacion-anonimizar">Escribe ANONIMIZAR para confirmar</label>{' '}
                    <input id="confirmacion-anonimizar" autoComplete="off" value={confirmacion} onChange={evento=>setConfirmacion(evento.target.value)} disabled={cambiandoEstado!==null} />{' '}
                    <button type="submit" disabled={confirmacion!=='ANONIMIZAR' || cambiandoEstado!==null}>{cambiandoEstado!==null?'Anonimizando…':'Confirmar anonimización definitiva'}</button>{' '}
                    <button type="button" disabled={cambiandoEstado!==null} onClick={()=>{
                        setParaAnonimizar(null);
                        setConfirmacion('');
                    }}>Cancelar</button>
                </form>
            </section>}

            {!cargando && !errorListado && <>
            <p>{datos?.total ?? 0} usuarios encontrados.</p>
            <div className="alpha-tabla"><table>
                <thead>
                    <tr><th>Nombre</th><th>RUT</th><th>Correo</th><th>Rol</th><th>Estado</th><th>Acciones</th></tr>
                </thead>
                <tbody>
                    {usuarios.map((u) => (
                        <tr key={u.id_usuario}>
                            <td>{u.nombres} {u.apellidos}</td>
                            <td>{u.estado==='Anonimizado'?'Retirado':u.rut}</td>
                            <td>{u.estado==='Anonimizado'?'Retirado':u.email}</td>
                            <td>{u.rol}</td>
                            <td>{u.estado}</td>
                            <td>{u.estado==='Anonimizado'? 'Baja definitiva' : <><button type="button" disabled={cambiandoEstado !== null || paraAnonimizar!==null || u.id_usuario === usuario.id_usuario} // boton que permite cambiar el estado del usuario
                                onClick={() => cambiarEstado(u)}>
                                {u.estado === 'Activo' ? 'Desactivar' : 'Activar'}
                            </button>{' '}{u.estado==='Inactivo' && u.id_usuario!==usuario.id_usuario && <button type="button" disabled={cambiandoEstado!==null || paraAnonimizar!==null}
                                onClick={()=>{
                                    setParaAnonimizar(u);
                                    setConfirmacion('');
                                    setError('');
                                    setOk('');
                                }}>Anonimizar usuario</button>}</>}</td>
                        </tr>
                    ))}
                </tbody>
            </table></div>
            {!usuarios.length && <p>No hay usuarios que coincidan con estos filtros.</p>}
            <Paginacion pagina={pagina} limite={datos?.limite} total={datos?.total} setPagina={setPagina} etiqueta="Páginas de usuarios" />
            </>}
        </section>
    );
}
