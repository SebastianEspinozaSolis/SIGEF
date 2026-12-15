const { gunzipSync } = require('node:zlib');
const ErrorHttp = require('./ErrorHttp');
const PREFIJO_FIRMA_COMPRIMIDA = 'sig:v1:gzip:';

// Valida la firma recibida del frontend antes de guardarla: formato, tamaño y datos de sus trazos.
// No crea ni muestra la firma, y tampoco verifica la identidad de quien firmo.
// Devuelve el texto original si es valido, null si es opcional y viene vacio, o lanza un error.
function validarFirma(valor, opcional = false) {
    if (opcional && (valor == null || valor === '')) return null;
    const fallar = () => { throw new ErrorHttp(400, 'La firma está dañada o supera el tamaño permitido. Vuelve a capturarla.'); };
    if (typeof valor !== 'string' || valor.length > 205000) return fallar();
    try {
        // Compatibilidad con firmas anteriores: no altera operaciones que ya tenían un UUID.
        const esFirmaPngAnterior = valor.startsWith('data:image/png;base64,');
        if (!esFirmaPngAnterior && !valor.startsWith(PREFIJO_FIRMA_COMPRIMIDA)) return fallar();
        const contenidoBase64 = valor.slice(esFirmaPngAnterior ? 22 : PREFIJO_FIRMA_COMPRIMIDA.length);
        if (!/^[A-Za-z0-9+/]+={0,2}$/.test(contenidoBase64)) return fallar();
        const contenidoBinario = Buffer.from(contenidoBase64, 'base64');
        if (contenidoBinario.length > 150 * 1024 || contenidoBinario.toString('base64') !== contenidoBase64) return fallar();
        if (esFirmaPngAnterior) {
            if (contenidoBinario.length < 24 || contenidoBinario.subarray(0,8).toString('hex') !== '89504e470d0a1a0a') return fallar();
            return valor;
        }
        // El límite también se aplica al descomprimir, antes de interpretar el JSON.
        const firmaDescomprimida = gunzipSync(contenidoBinario, { maxOutputLength: 1024 * 1024 }).toString('utf8');
        const datosFirma = JSON.parse(firmaDescomprimida);

        // Comprueba la estructura y los rangos de cada dato recibido.
        const esObjeto = valor => valor && typeof valor === 'object' && !Array.isArray(valor);
        const numeroEnRango = (valor, minimo, maximo) =>
            typeof valor === 'number' && Number.isFinite(valor) && valor >= minimo && valor <= maximo;
        const tieneSoloClavesPermitidas = (objeto, clavesPermitidas) =>
            esObjeto(objeto) && Object.keys(objeto).every(clave => clavesPermitidas.includes(clave));

        if (
            !tieneSoloClavesPermitidas(datosFirma, ['version', 'ancho', 'alto', 'trazos'])
            || datosFirma.version !== 1
            || !numeroEnRango(datosFirma.ancho, 1, 4096)
            || !numeroEnRango(datosFirma.alto, 1, 4096)
            || !Array.isArray(datosFirma.trazos)
            || !datosFirma.trazos.length
            || datosFirma.trazos.length > 200
        ) return fallar();

        // Cada trazo contiene los puntos capturados al mover el dedo, lapiz o raton.
        let totalPuntos = 0;
        for (const trazo of datosFirma.trazos) {
            if (
                !tieneSoloClavesPermitidas(trazo, [
                    'penColor', 'dotSize', 'minWidth', 'maxWidth',
                    'velocityFilterWeight', 'compositeOperation', 'points',
                ])
                || trazo.penColor !== '#172b42'
                || trazo.compositeOperation !== 'source-over'
                || !numeroEnRango(trazo.dotSize, 0, 100)
                || !numeroEnRango(trazo.minWidth, 0, 100)
                || !numeroEnRango(trazo.maxWidth, trazo.minWidth, 100)
                || !numeroEnRango(trazo.velocityFilterWeight, 0, 1)
                || !Array.isArray(trazo.points)
                || !trazo.points.length
            ) return fallar();
            totalPuntos += trazo.points.length;
            if (totalPuntos > 10000) return fallar();
            for (const punto of trazo.points) {
                if (
                    !tieneSoloClavesPermitidas(punto, ['x', 'y', 'time', 'pressure'])
                    || !numeroEnRango(punto.x, -4096, 8192)
                    || !numeroEnRango(punto.y, -4096, 8192)
                    || !numeroEnRango(punto.time, 0, Number.MAX_SAFE_INTEGER)
                    || !numeroEnRango(punto.pressure, 0, 1)
                ) return fallar();
            }
        }
        return valor;
    } catch { return fallar(); }
}
module.exports = { validarFirma };
