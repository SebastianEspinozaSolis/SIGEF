/*
 * Consulta y registro de pagos de un documento, con su saldo y movimientos de pago.
 * Permite abonar montos y muestra lo pendiente; el backend comprueba que el pago sea válido antes de guardarlo.
 */

import {fechaSantiago} from '../../utils/fechas';
import { pesos, evitarCambioConRueda } from '../../utils/importes';
import Paginacion from '../../components/Paginacion';
import { Fragment, useRef, useState } from 'react';
import { Link, useParams, useLocation } from 'react-router-dom';
import { api } from '../../api/cliente';
import useListado from '../../hooks/useListado';
import ErrorCarga from '../../components/ErrorCarga';
import './alpha.css';

export default function PagosDocumento({ cliente = false }) {
    const { proveedor, id } = useParams();
    const desdeFacturasPorPagar = useLocation().state?.desdeFacturasPorPagar === true;
    const { datos, error, cargando, recargar, pagina, setPagina } = useListado(`/api/pagos-documento/${id}`);
    const [monto, setMonto] = useState('');
    const [fecha, setFecha] = useState(() => fechaSantiago());
    const [observaciones, setObservaciones] = useState('');
    const [guardando, setGuardando] = useState(false);
    const [fallo, setFallo] = useState(null);
    const [mensaje, setMensaje] = useState('');
    const [observacionAbierta, setObservacionAbierta] = useState(null);
    const confirmacion = useRef(null);
    const volver = desdeFacturasPorPagar && !cliente ? '/compras/facturas-por-pagar' : cliente ? `/facturas-clientes/${id}` : `/compras/proveedores/${proveedor}/documentos`;
    async function guardar(evento) {
        evento.preventDefault();
        if (fecha > fechaSantiago()) {
            setFallo(new Error('La fecha de pago no puede ser posterior a hoy'));
            return;
        }
        if (!window.confirm(`¿Registrar un pago de ${pesos(monto)} CLP? Comprueba el monto antes de confirmar.`)) return;
        setGuardando(true);
        setFallo(null);
        setMensaje('');
        try {
            const solicitud = JSON.stringify({ id, monto, fecha, observaciones });
            if (confirmacion.current?.solicitud !== solicitud) confirmacion.current = { solicitud, id_operacion: crypto.randomUUID() };
            await api(`/api/pagos-documento/${id}`, { method: 'POST', body: { monto, fecha_pago: fecha, observaciones, id_operacion: confirmacion.current.id_operacion } });
            confirmacion.current = null;
            setMonto('');
            setObservaciones('');
            recargar();
            setMensaje('Pago registrado');
        } catch (errorOperacion) {
            setFallo(errorOperacion);
        }
        finally {
            setGuardando(false);
        }
    }
    if (error) return <section className="alpha"><ErrorCarga error={error} noEncontrado="Documento no encontrado" volver={volver} reintentar={recargar} /></section>;
    return <section className="alpha alpha-pagos"><Link className="boton" to={volver}><i className="bi bi-arrow-left" aria-hidden="true" /> {desdeFacturasPorPagar && !cliente ? 'Volver a facturas por pagar' : cliente ? 'Volver a la factura' : 'Volver a documentos'}</Link>
        <header className="encabezado-pagina"><h1>{cliente ? 'Cobros de la factura' : 'Pagos al proveedor'}</h1></header>
        {mensaje && <p role="status">{mensaje}</p>}
        {fallo && <div role="alert"><p>{fallo.message}</p>{Object.entries(fallo.errores || {}).map(([campo, texto]) => <p key={campo}>{texto}</p>)}</div>}
        {cargando ? <p role="status">Cargando…</p> : datos && <>
            <div className="alpha-cardex-articulo"><div>
                <p>{datos.documento.tipo_documento === 'boleta' ? 'Boleta' : 'Factura'}</p>
                <h2>Folio {datos.documento.folio}</h2>
            </div><strong>{datos.documento.estado_pago}</strong></div>
            <dl className="alpha-informe-indicadores alpha-pagos-importes">
                <div><dt>Total del documento</dt><dd>{pesos(datos.documento.total)} CLP</dd></div>
                <div><dt>{cliente ? 'Total cobrado' : 'Total pagado'}</dt><dd>{pesos(datos.documento.total_pagado)} CLP</dd></div>
                {Number(datos.documento.total_notas_credito) > 0 && <div><dt>Notas de crédito aplicadas</dt><dd>{pesos(datos.documento.total_notas_credito)} CLP</dd></div>}
                <div className="alpha-pagos-saldo"><dt>Saldo pendiente</dt><dd>{datos.documento.saldo_pendiente == null ? 'No aplica' : `${pesos(datos.documento.saldo_pendiente)} CLP`}</dd></div>
            </dl>
            {(cliente ? !datos.documento.id_cliente : String(datos.documento.id_proveedor) !== proveedor) ? <p role="alert">El documento no corresponde a esta pantalla.</p> : <>
            {Number(datos.documento.saldo_pendiente) > 0 && <>
            <h2>{cliente ? 'Registrar cobro' : 'Registrar pago'}</h2>
            <p>Puedes registrar un abono parcial o el saldo completo, en pesos enteros.</p>
            <form onSubmit={guardar}><fieldset className="alpha-campos alpha-pagos-campos" disabled={guardando}>
                <label>{cliente?'Monto recibido (CLP) *':'Monto pagado (CLP) *'}<input required type="number" min="1" max={datos.documento.saldo_pendiente} step="1" inputMode="numeric" onWheel={evitarCambioConRueda} value={monto} onChange={evento => setMonto(evento.target.value)} /></label>
                <label>Fecha del pago *<input required type="date" max={fechaSantiago()} value={fecha} onChange={evento => setFecha(evento.target.value)} />{fallo?.errores?.fecha_pago && <small>{fallo.errores.fecha_pago}</small>}</label>
                <label className="alpha-ejecutivos">Observaciones (opcional)<textarea rows={2} maxLength={2000} value={observaciones} onChange={evento => setObservaciones(evento.target.value)} /></label>
                <div className="alpha-ejecutivos"><button type="submit">{guardando ? 'Registrando…' : cliente ? 'Registrar cobro' : 'Registrar pago'}</button></div>
            </fieldset></form></>}
            <h2>{cliente ? 'Historial de cobros' : 'Historial de pagos'}</h2>
            <div className="alpha-tabla"><table><thead><tr><th scope="col">Fecha de pago</th><th scope="col">Monto (CLP)</th><th scope="col">Registrado por</th><th scope="col">Observaciones</th></tr></thead>
                <tbody>{datos.registros.map(pago => <Fragment key={pago.id_pago}><tr><td>{String(pago.fecha_pago).slice(0, 10).split('-').reverse().join('-')}</td><td>{pesos(pago.monto)}</td><td>{pago.nombres} {pago.apellidos}</td>
                    <td>{pago.observaciones ? <button type="button" aria-expanded={observacionAbierta===pago.id_pago} aria-controls={`observacion-pago-${pago.id_pago}`} onClick={()=>setObservacionAbierta(observacionAbierta===pago.id_pago?null:pago.id_pago)}>{observacionAbierta===pago.id_pago?'Ocultar observación':'Ver observación'}</button> : '—'}</td>
                </tr>{observacionAbierta===pago.id_pago && pago.observaciones && <tr id={`observacion-pago-${pago.id_pago}`}><td colSpan={4}><section className="alpha-nota-documento"><h3>Observación del pago</h3><p>{pago.observaciones}</p></section></td></tr>}</Fragment>)}</tbody></table></div>
            {!datos.total && <p>No hay pagos registrados.</p>}
            <Paginacion pagina={pagina} limite={datos.limite} total={datos.total} setPagina={setPagina} etiqueta="Paginación de pagos" />
            </>}
        </>}
    </section>;
}
