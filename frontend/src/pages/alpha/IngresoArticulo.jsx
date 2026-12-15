import { cantidadVisible } from '../../utils/movimientos';
/*
 * Entrada de materiales desde un artículo: permite registrar un ingreso o asociarlo a una compra pendiente.
 * Cuando se elige una compra, reutiliza su recepción y costo aplicado en lugar de crear un ingreso separado.
 */

import { pesos } from '../../utils/importes';
import { useState } from 'react';
import useListado from '../../hooks/useListado';
import { SelectorListado } from '../../components/SelectorPaginado';
import { tiposDocumento } from './configuracionFichas';
import { Recepcion } from './RecepcionesCompra';
import FormularioMovimiento from './FormularioMovimiento';

// La entrada desde el artículo reutiliza la misma confirmación y API de recepción.
export default function IngresoArticulo({ disponible, idArticulo, unidad, onConfirmado }) {
    const [asociar, setAsociar] = useState(false);
    return <div>
        <label className="alpha-movimiento-opcion"><input type="checkbox" checked={asociar} onChange={(evento)=>setAsociar(evento.target.checked)} /> Asociar a una compra pendiente</label>
        {asociar ? <ComprasPendientes idArticulo={idArticulo} unidad={unidad} onConfirmado={onConfirmado} />
            : <FormularioMovimiento disponible={disponible} tipo="INGRESO" idArticulo={idArticulo} unidad={unidad} onConfirmado={onConfirmado} />}
    </div>;
}
function ComprasPendientes({ idArticulo, unidad, onConfirmado }) {
    const listado = useListado(`/api/recepciones-compra/articulos/${idArticulo}/pendientes`);
    const [seleccion,setSeleccion]=useState(null);
    return <div>
        <SelectorListado compacto listado={listado} etiqueta="Compra y material pendiente" obligatorio={false}
            busqueda="Buscar compra por documento o proveedor" placeholder="Selecciona una compra"
            vacio="No hay compras pendientes de este artículo para esta búsqueda."
            valor={seleccion?.id_detalle_documento ?? ''} opcionActual={seleccion} campoId="id_detalle_documento"
            alCambiar={(_id, registro) => setSeleccion(registro)}
            nombre={linea => `${tiposDocumento.find(([tareaCatalogo]) => tareaCatalogo === linea.tipo_documento)?.[1]} ${linea.folio} — ${linea.razon_social} — Pendiente: ${cantidadVisible(linea.cantidad_pendiente)} ${unidad} — línea ${linea.id_detalle_documento}`} />
        {seleccion&&<>
            <p>Costo neto unitario aplicado: {pesos(seleccion.costo_unitario_aplicado)} CLP, incluidos los descuentos del documento.</p>
            <Recepcion key={seleccion.id_detalle_documento} id={seleccion.id_documento} idArticulo={idArticulo} idLinea={seleccion.id_detalle_documento}
                onConfirmado={()=>{
                    listado.recargar();
                    onConfirmado?.();
                }} />
        </>}
    </div>;
}
