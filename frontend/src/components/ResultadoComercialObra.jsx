/* Resultado y cobranza usan la misma copia materializada que el Resumen. */
import {Link} from 'react-router-dom';
import useRegistro from '../hooks/useRegistro';
import {pesos} from '../utils/importes';

export default function ResultadoComercialObra({id}) {
    const {datos,error,cargando,recargar}=useRegistro(`/api/resumen/obras/${id}`);
    if(cargando) return <p role="status">Consultando resultado comercial...</p>;
    if(error) return <p role="alert">No se pudo consultar el resultado: {error.message} <button type="button" onClick={recargar}>Reintentar</button></p>;
    if(!datos?.factura) return <p>La factura todavía no está incluida en la copia guardada. <Link className="boton" to="/beta/resumen">Actualiza el Resumen</Link> para incluirla.</p>;
    const f=datos.factura;
    const comercial=[['Venta facturada neta',f.venta_neta],['Rebajas por NC netas',f.notas_credito_netas],['Costo neto de materiales',f.costo_materiales_neto],['Resultado comercial parcial',f.resultado_comercial_parcial]];
    const cobranza=[['Total facturado',f.total],['Rebajas por NC',f.total_notas_credito],['Cobrado',f.pagado],['Saldo pendiente',f.saldo]];
    return <section aria-label="Resultado y cobranza de la obra">
        <h2>Resultado comercial y cobranza</h2>
        <p>Copia actualizada: {new Date(datos.actualizado_en).toLocaleString('es-CL',{timeZone:'America/Santiago'})}. <Link className="boton" to="/beta/resumen">Actualizar desde el Resumen</Link></p>
        <div className="alpha-campos">
            <section><h3>Resultado comercial parcial - netos</h3>
                <p>Venta neta menos NC netas y costo de materiales. No incluye mano de obra, transporte ni otros gastos; no representa utilidad final.</p>
                <table><tbody>{comercial.map(([nombre,valor])=><tr key={nombre}><th scope="row">{nombre}</th><td><strong>{pesos(valor)} CLP</strong></td></tr>)}</tbody></table>
                {Number(f.resultado_comercial_parcial)<0 && <p role="status">La venta neta tras NC no cubre el costo de materiales.</p>}
            </section>
            <section><h3>Cobranza - con IVA</h3><p>Los pagos cambian la cobranza, no el resultado comercial parcial.</p>
                <table><tbody>{cobranza.map(([nombre,valor])=><tr key={nombre}><th scope="row">{nombre}</th><td>{pesos(valor)} CLP</td></tr>)}</tbody></table>
                <p><Link className="boton" to={`/beta/facturas-clientes/${f.id_documento}/pagos`}>Registrar cobro o ver abonos</Link></p>
                <Link className="boton" to={`/beta/facturas-clientes/${f.id_documento}`}>Ver factura {f.folio}</Link>
            </section>
        </div>
    </section>;
}
