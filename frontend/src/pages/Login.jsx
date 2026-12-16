/*
 * Inicio de sesión del ERP mediante las credenciales del usuario.
 * Muestra los errores de acceso y, al entrar, permite continuar hacia las pantallas autorizadas.
 */

import { useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import logo from '../assets/logo-fyag.png';

// Página de login que permite a los usuarios autenticarse en la aplicación
export default function Login({ terreno = false }) {
    const { usuario, cargando, login, mensajeSesion, volverAlErp } = useAuth();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [ingresando, setIngresando] = useState(false);
    const [verPassword, setVerPassword] = useState(false);
    const envioEnCurso = useRef(false);

    // Si ya hay sesión, no tiene sentido ver el login
    if (cargando) return <p>Cargando...</p>;
    if (volverAlErp) return <Navigate to="/" replace />;
    if (usuario) return <Navigate to={terreno ? '/terreno/' : '/'} replace />;

    async function enviar(evento) {
        evento.preventDefault();
        if (envioEnCurso.current) return;
        envioEnCurso.current = true;
        setIngresando(true);
        setError('');
        try {
            await login(email, password);   // al guardar el usuario, la línea de arriba redirige sola
        } catch (errorOperacion) {
            setError(errorOperacion.message);
        } finally {
            envioEnCurso.current = false;
            setIngresando(false);
        }
    }

    // Renderiza el formulario de login con campos para correo y contraseña, y un botón para enviar
    return (
        <main className="login">
            <form onSubmit={enviar} className="login-tarjeta">
                <img src={logo} alt="Frío y Agroindustria" className="login-logo" />
                <h1>{terreno ? 'Acceso de técnicos' : 'Bienvenido a SIGEF'}</h1>
                <p className="login-ayuda">{terreno ? 'Ingresa para ver tus obras y hojas de tarea.' : 'Ingresa con tu correo y contraseña.'}</p>
                {mensajeSesion && <p role="status">{mensajeSesion}</p>}
                <label>Correo electrónico
                    <input type="email" maxLength={120} autoComplete="username" placeholder="nombre@empresa.cl" required
                        value={email} onChange={(evento) => setEmail(evento.target.value)} />
                </label>
                <label>Contraseña
                    <span className="login-password">
                        <input type={verPassword ? 'text' : 'password'} maxLength={72} autoComplete="current-password" required
                            value={password} onChange={(evento) => setPassword(evento.target.value)} />
                        <button type="button" onClick={() => setVerPassword((valorActual) => !valorActual)} aria-label={verPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
                            <i className={`bi ${verPassword ? 'bi-eye-slash' : 'bi-eye'}`} aria-hidden="true" />
                        </button>
                    </span>
                </label>
                {error && <p role="alert">{error}</p>}
                <button type="submit" className="login-entrar" disabled={ingresando}>{ingresando ? 'Ingresando…' : 'Entrar'}</button>
                <p className="login-alternativa">
                    <Link to={terreno ? '/login' : '/terreno/login'}>
                        <i className={`bi ${terreno ? 'bi-building' : 'bi-phone'}`} aria-hidden="true" /> {terreno ? 'Ir al acceso de oficina' : 'Soy técnico: ir al acceso de terreno'}
                    </Link>
                </p>
            </form>
            <p className="login-pie">Frío y Agroindustria SpA · SIGEF</p>
        </main>
    );
}
