/*
 * Registro y edición de documentos de proveedores, con los campos propios de factura, boleta, guía o nota de crédito.
 * Prepara detalles, descuentos y referencias según el tipo. Al guardar, el backend valida los importes y sus efectos sobre pagos y recepciones.
 */

import { pesos, evitarCambioConRueda } from '../../utils/importes';
import { fechaSantiago } from '../../utils/fechas';
import { Fragment, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/cliente';
import ErrorCarga from '../../components/ErrorCarga';
import SelectorPaginado from '../../components/SelectorPaginado';
import useListado from '../../hooks/useListado';
import { tiposDocumento } from './configuracionFichas';
import './alpha.css';
import { cantidadVisible } from '../../utils/movimientos';

const unidadesLegibles = { UN: 'Unidades', M: 'Metros', M2: 'Metros cuadrados', M3: 'Metros cúbicos', KG: 'Kilogramos', L: 'Litros' };
const nombreUnidad = codigo => unidadesLegibles[codigo] || codigo;

function hoy() {
    return fechaSantiago();
}

function TotalesRegistrados({ documento }) {
    return <section className="alpha-panel-totales"><h2>Importes registrados</h2>
        <p className="alpha-documento-ayuda">Corresponden al documento guardado. Los cambios se reflejarán al guardar de nuevo.</p>
        <dl className="alpha-totales">{[['Subtotal', documento.subtotal], ['Total neto', documento.total_neto], ['IVA', documento.iva], ['Total', documento.total]].map(([etiqueta, valor]) =>
            <div key={etiqueta}><dt>{etiqueta}</dt><dd>{pesos(valor)} CLP</dd></div>)}</dl>
    </section>;
}
export default function EditorDocumentoProveedor() {
    const { proveedor, id } = useParams();
    const [resultado, setResultado] = useState(null);
    const [version, setVersion] = useState(0);
    const clave = `${proveedor}-${id || 'nuevo'}-${version}`;
    useEffect(() => {
        let vigente = true;
        Promise.all([api(`/api/proveedores/${proveedor}`), id ? api(`/api/documentos-proveedor/${proveedor}/${id}`) : Promise.resolve(null)])
            .then(([ficha, documento]) => {
                if (vigente) setResultado({ clave, ficha, documento });
            })
            .catch((errorOperacion) => {
                if (vigente) setResultado({ clave, error: errorOperacion });
            });
        return () => {
            vigente = false;
        };
    }, [proveedor, id, version, clave]);
    if (resultado?.clave !== clave) return <p role="status">Cargando documento…</p>;
    if (resultado.error) return <ErrorCarga error={resultado.error}
        noEncontrado="Proveedor o documento no encontrado."
        volver={resultado.error.status === 404 ? '/compras/proveedores' : `/compras/proveedores/${proveedor}/documentos`}
        etiqueta={resultado.error.status === 404 ? 'Volver a proveedores' : 'Volver al listado'}
        reintentar={() => setVersion((valorActual) => valorActual + 1)} />;

    return <FormularioDocumento key={clave} proveedor={resultado.ficha} documento={resultado.documento} />;
}
function FormularioDocumento({ proveedor, documento }) {
    const bloqueado = Boolean(Number(documento?.total_notas_credito || 0) > 0 || documento?.tiene_recepciones || documento?.es_factura_guias || documento?.facturas_relacionadas?.length);
    const esNotaRegistrada = documento?.tipo_documento === 'nota_credito';
    const tienePagos = Number(documento?.total_pagado || 0) > 0;
    const navigate = useNavigate();
    const [formulario, setFormulario] = useState(() => ({ tipo_documento: documento?.tipo_documento || 'factura', folio: documento?.folio || '',
        fecha_emision: documento ? String(documento.fecha_emision).slice(0,10) : hoy(),
        fecha_vencimiento: documento?.fecha_vencimiento ? String(documento.fecha_vencimiento).slice(0,10) : '', observaciones: documento?.observaciones || '',
        id_documento_referencia: documento?.id_documento_referencia || '', descuento_general: documento?.descuento_general || '0',
        descuento_pronto_pago: documento?.descuento_pronto_pago || '0', tasa_iva: documento?.tasa_iva || '19', monto_neto_correccion: documento?.monto_neto_correccion || '' }));
    const [lineas, setLineas] = useState(() => (documento?.detalles || []).map((datosRegistro, indice) => ({ ...datosRegistro, clave: `guardado-${indice}` })));
    const [lineaEditando, setLineaEditando] = useState(null);
    const [capturando, setCapturando] = useState(false);
    const [facturarGuias, setFacturarGuias] = useState(Boolean(documento?.es_factura_guias));
    const [guias, setGuias] = useState([]);
    const esBoleta = formulario.tipo_documento === 'boleta';
    const esNota = formulario.tipo_documento === 'nota_credito';
    const [facturaOriginal, setFacturaOriginal] = useState(null);
    const tasaRebaja = esNotaRegistrada ? formulario.tasa_iva : facturaOriginal?.tasa_iva ?? '19';
    const rebaja = calcularRebaja(formulario.monto_neto_correccion, tasaRebaja);
    const excedeSaldo = Boolean(rebaja && facturaOriginal && rebaja.totalCentavos > centavos(facturaOriginal.saldo_pendiente));
    const siguiente = useRef(0);
    const [guardando, setGuardando] = useState(false);
    const [error, setError] = useState('');
    const [errores, setErrores] = useState({});
    const regreso = `/compras/proveedores/${proveedor.id_proveedor}/documentos`;
    function cambiar(evento) {
        if (evento.target.name === 'folio' && !/^[0-9]{0,10}$/.test(evento.target.value)) return;
        if (evento.target.name === 'tipo_documento') {
        setFacturarGuias(false);
        setGuias([]);
        setFacturaOriginal(null);
    }
        setFormulario((formularioActual) => ({ ...formularioActual, [evento.target.name]: evento.target.value, ...(evento.target.name === 'tipo_documento' && { id_documento_referencia: '' }) }));
    }
    function agregar(linea) {
        siguiente.current += 1;
        setLineas((lista) => lista.some(datosRegistro => String(datosRegistro.id_articulo) === String(linea.id_articulo)) ? lista : [...lista, { ...linea, clave: `nuevo-${siguiente.current}` }]);
    }
    async function guardar(evento) {
        evento.preventDefault();
        if (capturando || lineaEditando) return;
        setGuardando(true);
        setError('');
        setErrores({});
        try {
            if (esNota && (!rebaja || excedeSaldo)) throw new Error('Revisa el monto neto: debe ser mayor que cero y su total con IVA no puede superar el saldo pendiente de la factura.');
            const guardado = await api(`/api/documentos-proveedor/${proveedor.id_proveedor}${documento ? `/${documento.id_documento}` : ''}`, {
                method: documento ? 'PUT' : 'POST', body: { ...formulario, tasa_iva: '19', fecha_vencimiento: formulario.tipo_documento === 'factura' ? formulario.fecha_vencimiento : null,
                    ...(facturarGuias && !documento ? { guias: guias.map(guia => guia.id_documento), descuento_general: '0', descuento_pronto_pago: '0' } : {}),
                    ...(esNota ? { monto_neto_correccion: formulario.monto_neto_correccion, descuento_general: '0', descuento_pronto_pago: '0' } : { monto_neto_correccion: null }),
                    detalles: facturarGuias || esNota ? [] : lineas.map(({ clave, articulo, unidad_medida, costo_neto, costo_bruto, ...datosRegistro }) => {
                        void clave;
                        void articulo;
                        void unidad_medida;
                        return { ...datosRegistro, ...(esBoleta ? { costo_bruto } : { costo_neto }) };
                    }) },
            });
            navigate(`${regreso}/${guardado.id_documento}/comprobante`);
        } catch(errorOperacion) {
            setError(errorOperacion.message);
            setErrores(errorOperacion.errores || {});
        }
        finally {
            setGuardando(false);
        }
    }
    return <section className="alpha alpha-editor-documento">
        <p><Link className="boton" to={regreso}><i className="bi bi-arrow-left" aria-hidden="true" /> Volver a documentos</Link></p>
        <header className="encabezado-pagina"><h1>{documento ? `Editar ${tiposDocumento.find(([codigo]) => codigo === documento.tipo_documento)?.[1].toLowerCase() || 'documento'} · Folio ${documento.folio}` : 'Nuevo documento de proveedor'}</h1>
            {documento && <Link className="boton" to={`${regreso}/${documento.id_documento}/comprobante`}>Ver comprobante</Link>}
        </header>
        <div className="alpha-cardex-articulo"><div><p>Proveedor · {proveedor.rut_proveedor}</p><h2>{proveedor.razon_social}</h2></div></div>
        {!esNota && <details><summary>Registro del documento y recepción de materiales</summary><p>Registrar el documento no modifica existencias. Bodega confirmará por separado los materiales recibidos.</p></details>}
        {esNotaRegistrada && <p role="status">La nota de crédito registrada no admite edición.</p>}
        {tienePagos && <p role="status">El documento tiene pagos registrados y no admite edición.</p>}
        {bloqueado && !tienePagos && !esNotaRegistrada && <p role="status">Solo puedes editar folio, fechas y observaciones. Los materiales e importes están protegidos por sus recepciones o documentos asociados.</p>}
        <form onSubmit={guardar}><fieldset disabled={guardando || tienePagos || esNotaRegistrada}>
            <h2>Datos del documento</h2>
            <div className="alpha-campos">
                <label>Tipo de documento *<select name="tipo_documento" disabled={bloqueado || capturando || Boolean(lineaEditando)} value={formulario.tipo_documento} onChange={cambiar}>{tiposDocumento.map(([valor, nombre]) => <option key={valor} value={valor}>{nombre}</option>)}</select></label>
                <label>Número de documento *<input name="folio" inputMode="numeric" pattern="[1-9][0-9]{0,9}" title="Entre 1 y 10 dígitos, sin ceros iniciales" maxLength={10} value={formulario.folio} onChange={cambiar} required /></label>
                <label>Fecha de emisión *<input type="date" name="fecha_emision" value={formulario.fecha_emision} onChange={cambiar} required /></label>
                {formulario.tipo_documento === 'factura' && <label>Fecha de vencimiento *
                    <input type="date" name="fecha_vencimiento" min={formulario.fecha_emision || undefined} value={formulario.fecha_vencimiento} onChange={cambiar} required={formulario.tipo_documento === 'factura'} />
                    <span className="alpha-documento-ayuda">Puede coincidir con la emisión si la factura es al contado.</span>
                </label>}
                <label className="alpha-ejecutivos">{esNota ? 'Observaciones / Motivo *' : 'Observaciones (opcional)'}<textarea rows={2} name="observaciones" maxLength={5000} value={formulario.observaciones} onChange={cambiar} required={esNota} /></label>
                {esNota && <SelectorDocumentoOriginal proveedor={proveedor.id_proveedor} valor={formulario.id_documento_referencia} disabled={esNotaRegistrada}
                    alCambiar={valor => setFormulario(formularioActual => ({ ...formularioActual, id_documento_referencia: valor }))} alCargar={setFacturaOriginal} />}
            </div>
            {documento && <p className="alpha-documento-ayuda">Registrado el {new Date(documento.fecha_ingreso).toLocaleString('es-CL', { timeZone: 'America/Santiago' })}.</p>}
            {formulario.tipo_documento === 'factura' && !documento && <div className="alpha-documento-opcion"><label><span><input type="checkbox" disabled={capturando || Boolean(lineaEditando)} checked={facturarGuias} onChange={evento => {
                setFacturarGuias(evento.target.checked);
                setGuias([]);
            }} /> Facturar guías de despacho existentes</span></label></div>}
            {facturarGuias && <section><h2>Guías de despacho asociadas</h2><p>Los materiales se reciben desde las guías. Esta factura no genera una segunda recepción.</p>
                {!documento && <SelectorGuias proveedor={proveedor.id_proveedor} seleccionadas={guias} cambiar={setGuias} />}
                {Boolean(documento?.guias?.length) && <nav aria-label="Guías asociadas">{documento.guias.map(guia => <Link className="boton" key={guia.id_documento} to={`${regreso}/${guia.id_documento}/comprobante`}><i className="bi bi-truck" aria-hidden="true" /> Guía · Folio {guia.folio}</Link>)}</nav>}
            </section>}
            {esNota && <section><h2>Rebaja de la factura</h2>
                <label>Monto neto de descuento o corrección (CLP) *<input name="monto_neto_correccion" type="number" min="1" step="1" inputMode="numeric" onWheel={evitarCambioConRueda} required value={formulario.monto_neto_correccion} onChange={cambiar} /></label>
                {rebaja && <section className="alpha-panel-totales"><h2>Importe de la corrección</h2><dl className="alpha-totales"><div><dt>Neto a rebajar</dt><dd>{pesos(formulario.monto_neto_correccion)} CLP</dd></div><div><dt>IVA ({Number(tasaRebaja)} %)</dt><dd>{pesos(rebaja.iva)} CLP</dd></div><div><dt>Total a rebajar</dt><dd>{pesos(rebaja.total)} CLP</dd></div></dl></section>}
                {facturaOriginal && <p>Saldo pendiente de la factura: {pesos(facturaOriginal.saldo_pendiente)} CLP.</p>}
                {excedeSaldo && <p role="alert">El total a rebajar supera el saldo pendiente de la factura.</p>}
            </section>}
            {esBoleta && <p>Ingresa precios brutos en pesos enteros, con IVA incluido. La boleta queda pagada al registrarse.</p>}
            {!esNota && <fieldset disabled={bloqueado || facturarGuias} hidden={facturarGuias}>
            <h2>Materiales del documento</h2>
            {!bloqueado && <details className="alpha-documento-buscador"><summary>Buscar y agregar materiales</summary>
                <BuscadorArticulo agregar={agregar} seleccionados={lineas.map(datosRegistro => String(datosRegistro.id_articulo))} esBoleta={esBoleta} alCapturar={setCapturando} disabled={Boolean(lineaEditando)} />
            </details>}
            {!lineas.length && <p>Agrega los materiales del documento desde el buscador.</p>}
            {lineas.length > 0 && <div className="alpha-tabla"><table>
                <caption>Materiales añadidos al documento</caption>
                <thead><tr><th>Material</th><th>Cantidad</th><th>{esBoleta ? 'Costo bruto unitario (CLP)' : 'Costo neto unitario (CLP)'}</th>{!bloqueado && <th>Acciones</th>}</tr></thead>
                <tbody>{lineas.map(datosRegistro => <Fragment key={datosRegistro.clave}><tr>
                    <td>{datosRegistro.articulo}</td><td>{cantidadVisible(datosRegistro.cantidad)} {nombreUnidad(datosRegistro.unidad_medida).toLowerCase()}</td><td>{pesos(esBoleta ? datosRegistro.costo_bruto : datosRegistro.costo_neto)}</td>
                    {!bloqueado && <td><button type="button" disabled={capturando || Boolean(lineaEditando)} onClick={() => setLineaEditando(datosRegistro.clave)}>Editar</button>
                        <button type="button" disabled={capturando || Boolean(lineaEditando)} onClick={() => setLineas(lista => lista.filter(linea => linea.clave !== datosRegistro.clave))}>Quitar</button></td>}
                </tr>{lineaEditando === datosRegistro.clave && <tr><td colSpan={4}>
                    <EditorMaterial key={datosRegistro.clave} inicial={datosRegistro} esBoleta={esBoleta} editar
                        confirmar={linea => {
                            setLineas(lista => lista.map(l => l.clave === datosRegistro.clave ? linea : l));
                            setLineaEditando(null);
                        }}
                        cancelar={() => setLineaEditando(null)} />
                </td></tr>}</Fragment>)}</tbody>
            </table></div>}
            <h2>Descuentos del documento</h2>
            <details><summary>Cómo se aplican los descuentos</summary><p>Los tres descuentos por producto se aplican sucesivamente. Después se aplica el descuento general y luego el de pronto pago, sobre el conjunto del documento.</p></details>
            <div className="alpha-campos">
                {[['descuento_general', 'Descuento general (%)'], ['descuento_pronto_pago', 'Descuento por pago anticipado (%)']].map(([campo, etiqueta]) => <label key={campo}>
                    {etiqueta}<input name={campo} type="number" min="0" max="100" step="0.01" value={formulario[campo]} onChange={cambiar} required />
                </label>)}
            </div>
            <p>IVA: {esNota ? Number(tasaRebaja) : '19'} % {esBoleta ? "incluido en los precios" : formulario.tipo_documento === "guia_despacho" ? "referencial; la guía no genera deuda" : "sobre el neto"}.</p>
            <p className="alpha-documento-ayuda">El comprobante guardado mostrará el desglose de importes y el total definitivo.</p>
            </fieldset>}
            {documento && !esNota && <TotalesRegistrados documento={documento} />}
            {Object.entries(errores).map(([campo, mensaje]) => <p role="alert" key={campo}>{campo}: {mensaje}</p>)}
            {error && <p role="alert">{error}</p>}
            <div className="alpha-documento-acciones"><button type="submit" disabled={capturando || Boolean(lineaEditando) || (esNota ? !rebaja || !formulario.id_documento_referencia || !facturaOriginal || excedeSaldo : facturarGuias ? !documento && !guias.length : !lineas.length || lineas.length > 100)}>{guardando ? 'Guardando…' : documento ? 'Guardar cambios' : 'Registrar documento'}</button>
                <button type="button" onClick={() => navigate(regreso)}>Cancelar</button></div>
        </fieldset></form>
    </section>;
}
function Margen({ linea, esBoleta }) {
    const costo = (esBoleta ? Number(linea.costo_bruto) / 1.19 : Number(linea.costo_neto)) * ['descuento_1','descuento_2','descuento_3'].reduce((factor, campo) => factor * (1 - Number(linea[campo]) / 100), 1);
    const ventaNeta = Number(linea.precio_lista) / 1.19;
    return <p>Margen estimado sobre venta neta, tras descuentos de producto: {ventaNeta > 0 && Number.isFinite(costo) && (esBoleta ? linea.costo_bruto : linea.costo_neto) !== '' ? `${((ventaNeta - costo) / ventaNeta * 100).toFixed(2)} %` : '—'}. No incluye descuentos generales.</p>;
}
function EditorMaterial({ inicial, esBoleta, confirmar, cancelar, editar = false }) {
    const [linea, setLinea] = useState(() => ({ ...inicial }));
    const campos = useRef(null);
    useEffect(() => {
        campos.current?.querySelector('input')?.focus();
    }, []);
    function aceptar() {
        // Valida solo esta captura; no exige completar todavía las fechas del documento.
        for (const campo of campos.current.querySelectorAll('input,textarea,select')) {
            if (!campo.checkValidity()) {
                const desplegable = campo.closest('details');
                if (desplegable) desplegable.open = true;
                campo.reportValidity();
                return;
            }
        }
        confirmar(linea);
    }
    return <fieldset ref={campos} className="alpha-documento-material" onKeyDown={evento => {
        if (evento.key === 'Enter' && evento.target.tagName === 'INPUT') {
            evento.preventDefault();
            aceptar();
        }
    }}>
        <legend>{linea.articulo}</legend>
        <div className="alpha-campos">
            <label>Cantidad ({nombreUnidad(linea.unidad_medida).toLowerCase()}) *<input required type="number" min={linea.unidad_medida === 'UN' ? '1' : '0.001'} step={linea.unidad_medida === 'UN' ? '1' : '0.001'} inputMode="decimal"
                value={linea.cantidad} onChange={evento => setLinea({ ...linea, cantidad: evento.target.value })} /></label>
            <label>{esBoleta ? 'Costo bruto unitario (IVA incluido)' : 'Costo neto unitario (sin IVA)'} *
                <input required type="number" min="0" step="1" inputMode="numeric" onWheel={evitarCambioConRueda}
                    value={(esBoleta ? linea.costo_bruto : linea.costo_neto) ?? ''} onChange={evento => setLinea({ ...linea, [esBoleta ? 'costo_bruto' : 'costo_neto']: evento.target.value })} /></label>
            <label className="alpha-ejecutivos">Observaciones del material (opcional)<textarea rows={2} maxLength={2000} value={linea.observaciones || ''} onChange={evento => setLinea({ ...linea, observaciones: evento.target.value })} /></label>
        </div>
        <Descuentos campos={['descuento_1','descuento_2','descuento_3']} valores={linea} cambiar={valores => setLinea(actual => ({ ...actual, ...valores }))} />
        <details><summary>Precio de lista y margen estimado</summary><p>Precio de lista unitario (IVA incluido): {pesos(linea.precio_lista)} CLP.</p><Margen linea={linea} esBoleta={esBoleta} /></details>
        <div className="alpha-documento-acciones"><button type="button" className="boton-principal" onClick={aceptar}>{editar ? 'Guardar material' : 'Añadir al documento'}</button>
            <button type="button" onClick={cancelar}>Cancelar</button></div>
    </fieldset>;
}

function BuscadorArticulo({ agregar, seleccionados, esBoleta, alCapturar, disabled }) {
    const [seleccionado, setSeleccionado] = useState(null);
    function cerrar() {
        setSeleccionado(null);
        alCapturar(false);
    }
    function seleccionar(articuloCatalogo) {
        setSeleccionado({ id_articulo: articuloCatalogo.id_articulo, articulo: articuloCatalogo.nombre, unidad_medida: articuloCatalogo.unidad_medida, precio_lista: articuloCatalogo.precio_lista,
            cantidad: '', costo_neto: '', costo_bruto: '', descuento_1: '0', descuento_2: '0', descuento_3: '0', observaciones: '' });
        alCapturar(true);
    }
    const { q: busquedaActual, buscar, pagina, setPagina, datos, error, cargando, recargar } = useListado('/api/documentos-proveedor/articulos');
    return <fieldset disabled={disabled}><label>Busca por código o nombre del artículo<input type="search" maxLength={150} value={busquedaActual} onChange={(evento) => {
        cerrar();
        buscar(evento.target.value);
    }} /></label>
        {cargando ? <p role="status">Cargando artículos…</p> : error ? <p role="alert">{error.message}<button type="button" onClick={recargar}>Reintentar</button></p> : <>
            <div className="alpha-tabla"><table>
                <caption>Artículos disponibles</caption>
                <thead><tr><th>Código</th><th>Artículo</th><th>Unidad</th><th>Acciones</th></tr></thead>
                <tbody>{datos.registros.map((articuloCatalogo) => <Fragment key={articuloCatalogo.id_articulo}><tr>
                    <td>{articuloCatalogo.codigo_interno}</td><td>{articuloCatalogo.nombre}</td><td>{nombreUnidad(articuloCatalogo.unidad_medida)}</td>
                    <td><button type="button" disabled={seleccionados.includes(String(articuloCatalogo.id_articulo))} aria-expanded={seleccionado?.id_articulo === articuloCatalogo.id_articulo} onClick={() => seleccionar(articuloCatalogo)} aria-label={`Agregar ${articuloCatalogo.nombre}`}>{seleccionados.includes(String(articuloCatalogo.id_articulo)) ? 'Añadido' : 'Agregar'}</button></td>
                </tr>{seleccionado?.id_articulo === articuloCatalogo.id_articulo && <tr><td colSpan={4}>
                    <EditorMaterial key={articuloCatalogo.id_articulo} inicial={seleccionado} esBoleta={esBoleta} confirmar={linea => {
                        agregar(linea);
                        cerrar();
                    }} cancelar={cerrar} />
                </td></tr>}</Fragment>)}</tbody>
            </table></div>
            {!datos.registros.length && <p>No hay artículos activos para esta búsqueda.</p>}
            <button type="button" disabled={pagina <= 1} onClick={() => {
                cerrar();
                setPagina((paginaActual) => paginaActual - 1);
            }}>Anterior</button>
            <button type="button" disabled={pagina * datos.limite >= datos.total} onClick={() => {
                cerrar();
                setPagina((paginaActual) => paginaActual + 1);
            }}>Siguiente</button>
        </>}
    </fieldset>;
}

// Los descuentos no visibles se envían como cero, conservando el contrato de la API.
function Descuentos({ campos, valores, cambiar }) {
    const [visibles, setVisibles] = useState(() => campos.reduce((total, campo, indice) => Number(valores[campo]) > 0 ? indice + 1 : total, 0));
    function quitar(indice) {
        const anteriores = campos.slice(0, visibles).map((campo) => valores[campo]);
        anteriores.splice(indice, 1);
        cambiar(Object.fromEntries(campos.map((campo, i) => [campo, anteriores[i] ?? '0'])));
        setVisibles((cantidad) => cantidad - 1);
    }
    return <details><summary>Descuentos del material{visibles ? ` (${visibles})` : ' (sin descuentos)'}</summary>
        {!visibles && <p>Sin descuentos.</p>}
        {campos.slice(0, visibles).map((campo, indice) => <div className="alpha-documento-descuento" key={campo}>
            <label>Descuento {indice + 1} (%)
                <input type="number" min="0" max="100" step="0.01" required value={valores[campo]}
                    onChange={(evento) => cambiar({ [campo]: evento.target.value })} />
            </label>
            <button type="button" onClick={() => quitar(indice)}>Quitar descuento {indice + 1}</button>
        </div>)}
        <button type="button" disabled={visibles >= campos.length} onClick={() => {
            cambiar({ [campos[visibles]]: '0' });
            setVisibles((cantidad) => cantidad + 1);
        }}>Agregar descuento</button>
        <p className="alpha-documento-ayuda">Hasta {campos.length} descuentos aplicados sucesivamente.</p>
    </details>;
}

// Cada guía conserva su detalle y recepción; la selección solo crea el vínculo de facturación.
function SelectorGuias({ proveedor, seleccionadas, cambiar }) {
    const { q: busquedaActual, buscar, pagina, setPagina, datos, error, cargando, recargar } = useListado(`/api/documentos-proveedor/${proveedor}/guias-disponibles`);
    const [cargandoDetalle, setCargandoDetalle] = useState(false);
    const [errorDetalle, setErrorDetalle] = useState('');
    async function seleccionar(guia) {
        setCargandoDetalle(true);
        setErrorDetalle('');
        try {
            const detalle = await api(`/api/documentos-proveedor/${proveedor}/${guia.id_documento}`);
            cambiar(lista => lista.some(g => g.id_documento === detalle.id_documento) ? lista : [...lista, detalle]);
        } catch (errorOperacion) {
            setErrorDetalle(errorOperacion.message);
        }
        finally {
            setCargandoDetalle(false);
        }
    }
    // Suma los importes ya calculados por el servidor, sin recalcular descuentos ni IVA.
    const totales = Object.fromEntries(['subtotal', 'total_neto', 'iva', 'total'].map(campo => [campo, seleccionadas.reduce((suma, guia) => suma + Number(guia[campo]), 0)]));
    return <div><label>Buscar guía por folio<input type="search" value={busquedaActual} onChange={evento => buscar(evento.target.value)} /></label>
        {cargando ? <p role="status">Cargando guías…</p> : error ? <p role="alert">{error.message}<button type="button" onClick={recargar}>Reintentar</button></p> : <>
            <div className="alpha-tabla"><table><caption>Guías disponibles de este proveedor</caption><thead><tr><th>Folio</th><th>Acción</th></tr></thead>
                <tbody>{datos.registros.map(guia => <tr key={guia.id_documento}><td>{guia.folio}</td><td><button type="button" disabled={cargandoDetalle || seleccionadas.some(elemento => elemento.id_documento === guia.id_documento)} onClick={() => seleccionar(guia)}>Seleccionar guía {guia.folio}</button></td></tr>)}</tbody>
            </table></div>
            {!datos.registros.length && <p>No hay guías disponibles para esta búsqueda.</p>}
            <button type="button" disabled={pagina <= 1} onClick={() => setPagina(paginaActual => paginaActual - 1)}>Anterior</button><span>Página {pagina}</span>
            <button type="button" disabled={pagina * datos.limite >= datos.total} onClick={() => setPagina(paginaActual => paginaActual + 1)}>Siguiente</button>
        </>}
        {cargandoDetalle && <p role="status">Cargando materiales de la guía…</p>}{errorDetalle && <p role="alert">{errorDetalle}</p>}
        {seleccionadas.map(guia => <section key={guia.id_documento}><h3>Guía {guia.folio}</h3><Link className="boton" to={`/compras/proveedores/${proveedor}/documentos/${guia.id_documento}/comprobante`}>Ver comprobante de la guía</Link>
            <div className="alpha-tabla"><table><thead><tr><th>Material</th><th>Cantidad</th><th>Costo neto unitario</th><th>Total neto del material</th></tr></thead><tbody>
                {guia.detalles.map(datosRegistro => <tr key={datosRegistro.id_detalle_documento}><td>{datosRegistro.articulo}</td><td>{cantidadVisible(datosRegistro.cantidad)} {nombreUnidad(datosRegistro.unidad_medida).toLowerCase()}</td><td>{pesos(datosRegistro.costo_neto)}</td><td>{pesos(datosRegistro.desglose.total_neto)}</td></tr>)}
            </tbody></table></div><p>Subtotal: {pesos(guia.subtotal)} · Neto: {pesos(guia.total_neto)} · IVA: {pesos(guia.iva)} · Total: {pesos(guia.total)} CLP.</p>
            <button type="button" onClick={() => cambiar(lista => lista.filter(elemento => elemento.id_documento !== guia.id_documento))}>Quitar guía {guia.folio}</button>
        </section>)}
        {seleccionadas.length > 0 && <p role="status">Totales de las guías seleccionadas: subtotal {pesos(totales.subtotal)}, neto {pesos(totales.total_neto)}, IVA {pesos(totales.iva)}, total {pesos(totales.total)} CLP.</p>}
        <p>Se facturan guías completas, con sus descuentos por producto. No se agregan descuentos generales ni por pronto pago.</p>
    </div>;
}


function SelectorDocumentoOriginal({ proveedor, valor, disabled, alCambiar, alCargar }) {
    const [actual, setActual] = useState(null);
    const [error, setError] = useState('');
    useEffect(() => {
        if (!valor) {
            alCargar(null);
            return;
        }
        alCargar(null);
        let vigente = true;
        api(`/api/documentos-proveedor/${proveedor}/${valor}`)
            .then(datosRegistro => {
                if (vigente) {
                setActual(datosRegistro);
                setError('');
                alCargar(datosRegistro);
            }
            })
            .catch(errorOperacion => {
                if (vigente) setError(errorOperacion.message);
            });
        return () => {
            vigente = false;
        };
    }, [proveedor, valor, alCargar]);
    function nombre(documentoGuardado) {
        const fecha = String(documentoGuardado.fecha_emision).slice(0,10).split('-').reverse().join('/');
        return `Factura \u00b7 Folio ${documentoGuardado.folio} \u00b7 ${fecha} \u00b7 Saldo ${pesos(documentoGuardado.saldo_pendiente)} CLP`;
    }
    return <div>
        <SelectorPaginado ruta={`/api/documentos-proveedor/${proveedor}/referencias`}
            etiqueta="Factura original" busqueda="Buscar por folio" valor={valor}
            campoId="id_documento" nombre={nombre} disabled={disabled}
            opcionActual={String(actual?.id_documento) === String(valor) ? actual : null}
            seleccionado="Cargando documento seleccionado..." alCambiar={alCambiar}
            placeholder="Selecciona la factura que corrige la nota"
            vacio="No hay facturas con saldo pendiente de este proveedor." />
        {valor && error && <p role="alert">No se pudo consultar el documento seleccionado: {error}</p>}
    </div>;
}

// La vista previa usa céntimos enteros; el servidor valida y calcula el importe definitivo.
function centavos(valor) {
    if (!/^\d+(?:\.\d{1,2})?$/.test(String(valor))) return 0n;
    const [entero, fraccion = ''] = String(valor).split('.');
    return BigInt(entero) * 100n + BigInt(fraccion.padEnd(2, '0'));
}
function calcularRebaja(valor, tasa) {
    const neto = ((centavos(valor)+50n)/100n)*100n;
    if (neto <= 0n) return null;
    const iva = ((neto * centavos(tasa) + 500000n) / 1000000n)*100n;
    return { iva: Number(iva) / 100, total: Number(neto + iva) / 100, totalCentavos: neto + iva };
}
