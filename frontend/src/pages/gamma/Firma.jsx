/*
 * Captura de firma en pantalla con ratón o dedo mediante Signature Pad.
 * Entrega la firma al formulario que la solicita y permite limpiarla; el formulario decide a qué recepción o conformidad corresponde.
 */

import { useEffect, useId, useRef, useState } from 'react';
import SignaturePad from 'signature_pad';
import { codificarFirma, decodificarFirma } from '../../utils/firmas';

export default function Firma({ value = '', onChange, onEstadoChange, label = 'Firma', disabled = false }) {
    const canvas = useRef(null);
    const control = useRef(null);
    const callbacks = useRef({ onChange, onEstadoChange, disabled });
    const [estado, setEstado] = useState({ procesando: false, error: '' });
    const id = useId();
    useEffect(() => {
        callbacks.current = { onChange, onEstadoChange, disabled };
    }, [onChange, onEstadoChange, disabled]);

    useEffect(() => {
        const elemento = canvas.current;
        const capturadorFirma = new SignaturePad(elemento, { penColor: '#172b42', minWidth: 0.5, maxWidth: 2.5 });
        const controlFirma = { pad: capturadorFirma, ancho: 600, alto: 200, version: 0, ultimo: '', anterior: '', restaurando: false };
        control.current = controlFirma;
        controlFirma.avisar = (procesando, error = '') => {
            const nuevo = { procesando, error };
            setEstado(nuevo);
            callbacks.current.onEstadoChange?.(nuevo);
        };
        // La imagen anterior solo se dibuja si no fue limpiada o reemplazada mientras cargaba.
        controlFirma.pintarAnterior = texto => new Promise((resolve, reject) => {
            const version = controlFirma.version;
            const imagen = new Image();
            imagen.onload = () => {
                if (control.current === controlFirma && controlFirma.version === version && controlFirma.anterior === texto) {
                    elemento.getContext('2d').drawImage(imagen,0,0,controlFirma.ancho,controlFirma.alto);
                }
                resolve();
            };
            imagen.onerror = () => reject(new Error('No se pudo recuperar la firma anterior.'));
            imagen.src = texto;
        });
        const redimensionar = () => {
            const dimensionesLienzo = elemento.getBoundingClientRect();
            if (!dimensionesLienzo.width || !dimensionesLienzo.height) return;
            const trazos = capturadorFirma.toData();
            const escalaHorizontal = dimensionesLienzo.width / controlFirma.ancho, escalaVertical = dimensionesLienzo.height / controlFirma.alto;
            const ratio = Math.max(window.devicePixelRatio || 1, 1);
            elemento.width = Math.round(dimensionesLienzo.width * ratio);
            elemento.height = Math.round(dimensionesLienzo.height * ratio);
            elemento.getContext('2d').scale(ratio,ratio);
            controlFirma.ancho = dimensionesLienzo.width;
            controlFirma.alto = dimensionesLienzo.height;
            capturadorFirma.clear();
            if (controlFirma.anterior) {
                const version = controlFirma.version;
                controlFirma.pintarAnterior(controlFirma.anterior).catch(() => {
                    if (control.current === controlFirma && version === controlFirma.version) controlFirma.avisar(false,'No se pudo recuperar la firma anterior.');
                });
            }
            else if (trazos.length) capturadorFirma.fromData(trazos.map(trazo => ({ ...trazo, points: trazo.points.map(punto => ({ ...punto, x: punto.x * escalaHorizontal, y: punto.y * escalaVertical })) })));
        };
        redimensionar();
        const comenzar = () => {
            controlFirma.version++;
            controlFirma.avisar(true);
        };
        const terminar = async () => {
            const version = ++controlFirma.version;
            try {
                const texto = await codificarFirma(structuredClone(capturadorFirma.toData()),controlFirma.ancho,controlFirma.alto);
                if (control.current !== controlFirma || version !== controlFirma.version) return;
                controlFirma.ultimo = texto;
                callbacks.current.onChange(texto);
                controlFirma.avisar(false);
            } catch (errorOperacion) {
                if (control.current === controlFirma && version === controlFirma.version) controlFirma.avisar(false,errorOperacion.message);
            }
        };
        capturadorFirma.addEventListener('beginStroke',comenzar);
        capturadorFirma.addEventListener('endStroke',terminar);
        const observador = new ResizeObserver(redimensionar);
        observador.observe(elemento);
        return () => {
            control.current = null;
            controlFirma.version++;
            observador.disconnect();
            capturadorFirma.off();
            capturadorFirma.removeEventListener('beginStroke',comenzar);
            capturadorFirma.removeEventListener('endStroke',terminar);
        };
    }, []);

    useEffect(() => {
        const controlFirma = control.current;
        if (value === controlFirma.ultimo) return;
        const version = ++controlFirma.version;
        controlFirma.restaurando = true;
        controlFirma.pad.off();
        controlFirma.pad.clear();
        controlFirma.anterior = '';
        controlFirma.avisar(true);
        const restaurar = async () => {
            if (value.startsWith('data:image/png;base64,')) {
                controlFirma.anterior = value;
                await controlFirma.pintarAnterior(value);
            } else if (value) {
                const datos = await decodificarFirma(value);
                if (control.current !== controlFirma || version !== controlFirma.version) return;
                controlFirma.pad.fromData(datos.trazos.map(trazo => ({ ...trazo, points: trazo.points.map(punto => ({ ...punto, x: punto.x * controlFirma.ancho / datos.ancho, y: punto.y * controlFirma.alto / datos.alto })) })));
            }
            if (control.current !== controlFirma || version !== controlFirma.version) return;
            controlFirma.ultimo = value;
            controlFirma.restaurando = false;
            if (!callbacks.current.disabled && !controlFirma.anterior) controlFirma.pad.on();
            controlFirma.avisar(false);
        };
        restaurar().catch(error => {
            if (control.current === controlFirma && version === controlFirma.version) {
                controlFirma.restaurando = false;
                controlFirma.avisar(false,error.message);
            }
        });
    }, [value]);

    useEffect(() => {
        const controlFirma = control.current;
        if (disabled || controlFirma.restaurando || controlFirma.anterior) controlFirma.pad.off();
        else controlFirma.pad.on();
    }, [disabled]);

    function limpiar() {
        const controlFirma = control.current;
        controlFirma.version++;
        controlFirma.anterior = '';
        controlFirma.ultimo = '';
        controlFirma.restaurando = false;
        controlFirma.pad.clear();
        if (!disabled) controlFirma.pad.on();
        callbacks.current.onChange('');
        controlFirma.avisar(false);
    }
    return <div className="gamma-firma">
        <span id={id}>{label}</span>
        <p className="gamma-ayuda" id={`${id}-ayuda`}>Firma dentro del recuadro.</p>
        <canvas ref={canvas} width="600" height="200" role="img" aria-labelledby={id} aria-describedby={`${id}-ayuda`} />
        <button type="button" disabled={disabled || (!value && !estado.error)} onClick={limpiar}>Limpiar firma</button>
        <span className="gamma-ayuda" role="status">{estado.procesando ? 'Guardando firma…' : value ? 'Firma capturada.' : 'Sin firma.'}</span>
        {value.startsWith('data:image/png;base64,') && <p>Firma anterior recuperada. Para reemplazarla, limpia y vuelve a firmar.</p>}
        {estado.error && <p role="alert">{estado.error}</p>}
    </div>;
}
