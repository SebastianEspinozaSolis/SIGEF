// Visor de firmas registradas: reconstruye trazos sin permitir edición.
import { useEffect, useState } from 'react';
import SignaturePad from 'signature_pad';
import { decodificarFirma } from '../utils/firmas';

export default function FirmaGuardada({ texto, descripcion = 'Firma de conformidad del cliente con el trabajo realizado' }) {
    const [resultado, setResultado] = useState(null);
    useEffect(() => {
        let vigente = true;
        // Se dibuja en un lienzo auxiliar; la imagen visible no permite editar la firma.
        async function dibujar() {
            if (texto.startsWith('data:image/png;base64,')) return texto;
            const datos = await decodificarFirma(texto);
            const canvas = document.createElement('canvas');
            const escala = Math.min(1, 900 / datos.ancho, 400 / datos.alto);
            canvas.width = Math.max(1, Math.round(datos.ancho * escala));
            canvas.height = Math.max(1, Math.round(datos.alto * escala));
            const visorFirma = new SignaturePad(canvas);
            visorFirma.off();
            visorFirma.fromData(datos.trazos.map(trazo => ({ ...trazo, points: trazo.points.map(punto => ({ ...punto, x: punto.x * escala, y: punto.y * escala })) })));
            return canvas.toDataURL('image/png');
        }
        dibujar().then(imagen => { if (vigente) setResultado({ imagen }); })
            .catch(() => { if (vigente) setResultado({ error: true }); });
        // Ignora una conversión que termine después de cambiar la firma o retirar el visor.
        return () => { vigente = false; };
    }, [texto]);
    if (!resultado) return <p role="status">Preparando firma…</p>;
    if (resultado.error) return <p role="alert">No se pudo mostrar la firma registrada.</p>;
    return <img src={resultado.imagen} alt={descripcion} style={{ maxWidth: '100%', height: 'auto', background: '#fff', border: '1px solid #64748b' }} />;
}

