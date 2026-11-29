// Crea el administrador inicial; solicita y confirma la contraseña sin mostrarla.
const bcrypt = require('bcryptjs');
const readline = require('node:readline');
const { Writable } = require('node:stream');
const pool = require('../db');
const config = require('../config');
const { validarEmail, validarPassword } = require('../utils/validaciones');

function correoValido(email) {
    const correo = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!validarEmail(correo)) throw new Error('Ingresa un correo válido para el administrador.');
    return correo;
}

function pedirPassword(pregunta) {
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
        throw new Error('Ejecuta el script en una terminal interactiva para escribir la contraseña de forma oculta.');
    }
    // Readline procesa escritura y borrado, pero esta salida descarta el eco de las teclas.
    const salidaOculta = new Writable({ write(_texto, _codificacion, listo) { listo(); } });
    const entrada = readline.createInterface({ input: process.stdin, output: salidaOculta, terminal: true, historySize: 0 });
    process.stdout.write(pregunta);
    return new Promise((resolve, reject) => {
        entrada.once('SIGINT', () => { entrada.close(); });
        entrada.once('close', () => {
            process.stdout.write('\n');
            salidaOculta.end();
            reject(new Error('Creación cancelada.'));
        });
        entrada.question('', password => {
            resolve(password);
            entrada.close();
        });
    });
}

async function crearAdministrador(email, password, confirmacion) {
    const correo = correoValido(email);
    if (!validarPassword(password)) {
        throw new Error('La contraseña debe tener mínimo 8 caracteres, una letra, un número y no superar el tamaño permitido.');
    }
    if (password !== confirmacion) throw new Error('La confirmación de contraseña no coincide.');
    const rol = await pool.query('SELECT id_rol FROM rol WHERE nombre_rol = $1', [config.roles.ADMIN]);
    if (!rol.rows[0]) throw new Error('Falta el rol Administrador General. Ejecuta db/seed.sql antes de crear la cuenta.');
    const hash = await bcrypt.hash(password, 10);
    try {
        await pool.query(
            `INSERT INTO usuario (rut, nombres, apellidos, email, password_hash, id_rol)
            VALUES ($1, $2, $3, $4, $5, $6)`,
            ['11111111-1', 'Administrador', 'General', correo, hash, rol.rows[0].id_rol]
        );
    } catch (err) {
        if (err.code === '23505') throw new Error('Ya existe una cuenta con ese correo o con el RUT del administrador inicial. No se modificó la cuenta existente.');
        throw err;
    }
    return correo;
}

async function main() {
    const argumentos = process.argv.slice(2);
    if (argumentos.length !== 1) throw new Error('Uso: node src/scripts/crearAdmin.js correo (la contraseña se solicitará de forma oculta).');
    const email = correoValido(argumentos[0]);
    const password = await pedirPassword('Contraseña: ');
    const confirmacion = await pedirPassword('Confirmar contraseña: ');
    const correo = await crearAdministrador(email, password, confirmacion);
    console.log('Administrador creado:', correo);
}

if (require.main === module) {
    main().catch(err => {
        console.error('Error:', err.message);
        process.exitCode = 1;
    }).finally(() => pool.end());
}

module.exports = { crearAdministrador };
