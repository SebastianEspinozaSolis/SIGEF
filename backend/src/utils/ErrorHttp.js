// Agrupa el codigo HTTP, el mensaje y los errores por campo en un mismo objeto.
// app.js los envia al frontend de forma uniforme para mostrar el aviso correspondiente.
// Asi los servicios pueden indicar un error esperado sin usar res directamente.
class ErrorHttp extends Error {
    constructor(status, mensaje, errores) {
        super(mensaje);
        this.status = status;
        this.errores = errores;
    }
}

module.exports = ErrorHttp;
