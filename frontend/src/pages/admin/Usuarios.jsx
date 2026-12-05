/*
 * Listado de usuarios para administración: muestra sus cuentas y permite activarlas o inactivarlas.
 * La creación tiene un formulario separado; este listado consulta la API y permite reintentar si falla la carga.
 */

import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../../api/cliente';
import { useAuth } from '../../context/AuthContext';

// Listado de usuarios y acciones de estado existentes.

export default function Usuarios() {
    const { usuario } = useAuth();
    const location = useLocation();
    const [cambiandoEstado, setCambiandoEstado] = useState(null);
    const [usuarios, setUsuarios] = useState([]);
    const [cargando, setCargando] = useState(true);
    const [errorListado, setErrorListado] = useState('');
    const [version, setVersion] = useState(0);
    const [error, setError] = useState('');
    const [ok, setOk] = useState(location.state?.mensaje || '');
    const [paraAnonimizar,setParaAnonimizar]=useState(null);
    const [confirmacion,setConfirmacion]=useState('');

    // Se cargan los usuarios desde la API al montar el componente
    useEffect(() => {
        let vigente = true;
        api('/api/usuarios')
            .then((datos) => { if (vigente) { setUsuarios(datos); setErrorListado(''); } })
            .catch((e) => { if (vigente) setErrorListado(e.message); })
            .finally(() => { if (vigente) setCargando(false); });
        return () => { vigente = false; };
    }, [version]);

    // Permite cambiar el estado de un usuario (Activo/Inactivo) mediante un PATCH a la API
    async function cambiarEstado(u) {
        setError('');
        setOk('');
        setCambiandoEstado(u.id_usuario);
        try {
            const actualizado = await api(`/api/usuarios/${u.id_usuario}/estado`, {
                method: 'PATCH', body: { estado: u.estado === 'Activo' ? 'Inactivo' : 'Activo' },
            });
            setUsuarios((lista) => lista.map((item) => item.id_usuario === u.id_usuario
                ? { ...item, estado: actualizado.estado } : item));
            setOk('Estado actualizado');
        } catch (err) {
            setError(err.message);
        } finally {
            setCambiandoEstado(null);
        }
    }

    // La baja definitiva se confirma por separado para evitar una seleccion accidental.
    async function anonimizar(e) {
        e.preventDefault();
        if(cambiandoEstado!==null || !paraAnonimizar || confirmacion!=='ANONIMIZAR')return;
        setCambiandoEstado(paraAnonimizar.id_usuario);setError('');setOk('');
        try {
            const actualizado=await api(`/api/usuarios/${paraAnonimizar.id_usuario}/anonimizar`,{method:'POST',body:{confirmacion}});
            setUsuarios(lista=>lista.map(u=>u.id_usuario===actualizado.id_usuario?{...u,...actualizado}:u));
            setParaAnonimizar(null);setConfirmacion('');
            setOk('Usuario anonimizado. Su historial conserva el identificador interno.');
        }catch(err){setError(err.message);}finally{setCambiandoEstado(null);}
    }

    return (
        <div>
            <h2>Usuarios</h2>

            <Link to="/admin/usuarios/nuevo">Nuevo usuario</Link>

            {error && <p role="alert">{error}</p>}
            {ok && <p role="status">{ok}</p>}
            {errorListado && <p role="alert">No se pudo cargar el listado: {errorListado}
                <button type="button" onClick={() => { setCargando(true); setErrorListado(''); setVersion((v) => v + 1); }}>Reintentar</button>
            </p>}
            {cargando && <p role="status">Cargando usuarios…</p>}

            {paraAnonimizar && <section aria-labelledby="titulo-anonimizar">
                <h3 id="titulo-anonimizar">Anonimizar a {paraAnonimizar.nombres} {paraAnonimizar.apellidos}</h3>
                <p>Esta acción es irreversible. Se retirarán su RUT, nombre, apellidos y correo de la cuenta y de las auditorías de su ficha. El historial conservará su identificador interno.</p>
                <p>Primero deben resolverse sus obras activas y materiales asignados. No podrá reactivarse esta cuenta; si vuelve a la empresa, deberás crear otra.</p>
                <form onSubmit={anonimizar}>
                    <label htmlFor="confirmacion-anonimizar">Escribe ANONIMIZAR para confirmar</label>{' '}
                    <input id="confirmacion-anonimizar" autoComplete="off" value={confirmacion} onChange={e=>setConfirmacion(e.target.value)} disabled={cambiandoEstado!==null} />{' '}
                    <button type="submit" disabled={confirmacion!=='ANONIMIZAR' || cambiandoEstado!==null}>{cambiandoEstado!==null?'Anonimizando…':'Confirmar anonimización definitiva'}</button>{' '}
                    <button type="button" disabled={cambiandoEstado!==null} onClick={()=>{setParaAnonimizar(null);setConfirmacion('');}}>Cancelar</button>
                </form>
            </section>}

            {!cargando && !errorListado && <>
            <table>
                <thead>
                    <tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Estado</th><th>Acciones</th></tr>
                </thead>
                <tbody>
                    {usuarios.map((u) => (
                        <tr key={u.id_usuario}>
                            <td>{u.nombres} {u.apellidos}</td>
                            <td>{u.estado==='Anonimizado'?'—':u.email}</td>
                            <td>{u.rol}</td>
                            <td>{u.estado}</td>
                            <td>{u.estado==='Anonimizado'? 'Baja definitiva' : <><button type="button" disabled={cambiandoEstado !== null || paraAnonimizar!==null || u.id_usuario === usuario.id_usuario} // boton que permite cambiar el estado del usuario
                                onClick={() => cambiarEstado(u)}>
                                {u.estado === 'Activo' ? 'Desactivar' : 'Activar'}
                            </button>{' '}{u.estado==='Inactivo' && u.id_usuario!==usuario.id_usuario && <button type="button" disabled={cambiandoEstado!==null || paraAnonimizar!==null}
                                onClick={()=>{setParaAnonimizar(u);setConfirmacion('');setError('');setOk('');}}>Anonimizar usuario</button>}</>}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
            {!usuarios.length && <p>No hay usuarios para mostrar.</p>}
            </>}
        </div>
    );
}
