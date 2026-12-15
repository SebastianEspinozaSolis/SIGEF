/*
 * Formulario de creación de usuarios: recoge identidad, credenciales y perfil.
 * Envía los datos al backend y muestra los errores para corregirlos antes de guardar.
 */

import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api/cliente';
import '../alpha/alpha.css';

const vacio = { rut: '', nombres: '', apellidos: '', email: '', password: '', id_rol: '' };

// La creación conserva los campos y validaciones del formulario original.
export default function CrearUsuario() {
    const navigate = useNavigate();
    const [formulario, setFormulario] = useState(vacio);
    const [roles, setRoles] = useState([]);
    const [errorRoles, setErrorRoles] = useState('');
    const [version, setVersion] = useState(0);
    const [error, setError] = useState('');
    const [errores, setErrores] = useState({});
    const [guardando, setGuardando] = useState(false);
    useEffect(() => {
        let vigente = true;
        api('/api/roles')
            .then((lista) => {
                if (vigente) {
                setRoles(lista);
                setErrorRoles('');
            }
            })
            .catch((errorOperacion) => {
                if (vigente) setErrorRoles(errorOperacion.message);
            });
        return () => {
            vigente = false;
        };
    }, [version]);
    function cambiar(evento) {
        setFormulario((anterior) => ({ ...anterior, [evento.target.name]: evento.target.value }));
    }
    async function crear(evento) {
        evento.preventDefault();
        setError('');
        setErrores({});
        setGuardando(true);
        try {
            await api('/api/usuarios', {
                method: 'POST',
                body: { ...formulario, id_rol: Number(formulario.id_rol) },
            });
            navigate('/admin/usuarios', { state: { mensaje: 'Usuario creado' } });
        } catch (errorOperacion) {
            setError(errorOperacion.message);
            setErrores(errorOperacion.errores || {});
        } finally {
            setGuardando(false);
        }
    }
    return <section className="alpha alpha-crear-usuario">
        <p><Link className="boton" to="/admin/usuarios"><i className="bi bi-arrow-left" aria-hidden="true" /> Volver a usuarios</Link></p>
        <header className="encabezado-pagina"><h1>Crear usuario</h1></header>
        {errorRoles && <p role="alert">No se pudieron cargar los roles: {errorRoles}
            <button type="button" onClick={() => setVersion((valorActual) => valorActual + 1)}>Reintentar</button></p>}
            <form onSubmit={crear}>
                <fieldset className="alpha-usuario-formulario" disabled={guardando || !roles.length || Boolean(errorRoles)}>
                <fieldset className="alpha-campos"><legend>Datos personales</legend>
                <label>RUT *<input name="rut" maxLength={12} placeholder="Ej.: 12345678-5" value={formulario.rut} onChange={cambiar} required />
                {errores.rut && <small>{errores.rut}</small>}</label>

                <label>Nombres *<input name="nombres" autoComplete="given-name" maxLength={80} value={formulario.nombres} onChange={cambiar} required />
                {errores.nombres && <small>{errores.nombres}</small>}</label>

                <label>Apellidos *<input name="apellidos" autoComplete="family-name" maxLength={80} value={formulario.apellidos} onChange={cambiar} required />
                {errores.apellidos && <small>{errores.apellidos}</small>}</label>
                </fieldset>
                <fieldset className="alpha-campos"><legend>Acceso al sistema</legend>

                <label>Correo electrónico *<input name="email" type="email" autoComplete="off" maxLength={120} value={formulario.email} onChange={cambiar} required />
                {errores.email && <small>{errores.email}</small>}</label>

                <label>Contraseña *<input autoComplete="new-password" name="password" type="password" maxLength={72} value={formulario.password} onChange={cambiar} required minLength={8} aria-describedby="usuario-password-ayuda" />
                <span className="alpha-usuario-ayuda" id="usuario-password-ayuda">Al menos 8 caracteres, con una letra y un número.</span>
                {errores.password && <small>{errores.password}</small>}</label>

                <label>Rol *<select name="id_rol" value={formulario.id_rol} onChange={cambiar} required>
                    <option value="">Selecciona un rol</option>
                    {roles.map((registro) => (
                        <option key={registro.id_rol} value={registro.id_rol}>{registro.nombre_rol}</option>
                    ))}
                </select>
                {errores.id_rol && <small>{errores.id_rol}</small>}</label>
                </fieldset>
                <div className="alpha-tarea-acciones">
                <button type="submit">{guardando ? 'Creando…' : 'Crear usuario'}</button>
                <button type="button" onClick={() => navigate('/admin/usuarios')}>Cancelar</button>
                </div>
                </fieldset>
            </form>


        {error && <p role="alert">{error}</p>}
    </section>;
}
