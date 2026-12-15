/*
 * Historial de acciones registradas por el sistema para el administrador general.
 * Permite consultar y filtrar los registros; esta pantalla no modifica las operaciones del historial.
 */

import { Fragment, useState } from 'react';
import useRegistro from '../../hooks/useRegistro';
import SelectorPaginado from '../../components/SelectorPaginado';
import '../alpha/alpha.css';
import './auditoria.css';

const filtrosVacios = { id_usuario: '', accion: '' };
const limite = 20;

const etiquetas={id:'ID',rut:'RUT',iva:'IVA',pmp:'PMP',password:'contraseña',nc:'nota de crédito',
    razon_social:'Razón social',stock_actual:'Stock actual',stock_comprometido:'Stock comprometido',stock_minimo:'Stock mínimo',
    id_usuario:'Usuario (número)',id_rol:'Rol (número)',id_obra:'Obra (número)',id_articulo:'Artículo (número)',
    id_operacion_offline:'Identificador de sincronización',id_operacion:'Identificador de operación',
    precio_pmp:'Costo PMP',precio_lista:'Precio de lista',fecha_emision:'Fecha de emisión',descripcion:'Descripción',
    justificacion:'Justificación',observacion:'Observación',telefono:'Teléfono',email:'Correo',
    datos_personales_retirados:'Datos personales retirados',respuesta:'Resultado del envío',tipo:'Tipo de registro',
    id_registro:'Registro creado (número)',id_presupuesto:'Presupuesto (número)',id_recepcion:'Entrega (número)',
    id_detalle_presupuesto:'Tarea presupuestada (número)',numero_unidad:'Unidad de la tarea',
    revision_pendiente:'Pendiente de revisión en oficina',repetida:'Envío ya recibido anteriormente',
    fecha_servicio:'Fecha del servicio',horas_trabajadas:'Horas trabajadas',sin_materiales:'Obra sin materiales',
    conteo_referencia:'Conteo que respalda el ajuste',id_inventario:'Conteo (número)',id_detalle_inventario:'Detalle del conteo (número)',stock_sistema:'Sistema al contar',stock_fisico:'Cantidad contada',stock_disponible:'Disponible en bodega'};
const apartados={usuario:'Usuarios',cliente:'Clientes',proveedor:'Proveedores',articulo:'Artículos',
    obra:'Obras',presupuesto:'Presupuestos',movimiento_cardex:'Cardex',hoja_de_servicio:'Hojas de servicio',
    documento_tributario:'Documentos',pago_documento:'Pagos',recepcion_material:'Entregas a técnicos',
    inventario_fisico:'Inventario físico',detalle_inventario_fisico:'Conteos de inventario',
    tarea_servicio:'Tareas de servicio',categoria_servicio:'Categorías de servicio',categoria_articulo:'Categorías de artículos'};
const acciones={GAMMA_SINCRONIZAR:'Sincronizar desde terreno',FACTURAR_CLIENTE:'Emitir factura de cliente',
    NC_CLIENTE:'Emitir nota de crédito de cliente',CAMBIAR_PASSWORD:'Cambiar contraseña',ANONIMIZAR_USUARIO:'Anonimizar usuario',
    ENVIAR_REVISION:'Enviar trabajo a revisión',ESTADO_OBRA:'Cambiar estado de la obra'};
// Estos datos siguen disponibles en los originales, fuera de la lectura cotidiana.
function campoTecnico(campo) {
    return campo.ruta.some(clave => ['solicitud_digest','id_operacion_offline','id_operacion','operacion_base'].includes(clave));
}
function legible(texto='') {
    if(etiquetas[texto])return etiquetas[texto];
    const frase=String(texto).split('_').map(palabra=>etiquetas[palabra.toLowerCase()] || palabra.toLowerCase()).join(' ');
    return frase.charAt(0).toUpperCase()+frase.slice(1);
}
// Recorre los campos anidados para comparar valores, sin depender del orden de las claves.
function campos(datos,ruta=[],resultado=new Map()) {
    if(datos && typeof datos==='object' && Object.keys(datos).length) {
        Object.entries(datos).forEach(([clave,valor])=>campos(valor,[...ruta,Array.isArray(datos)?`Elemento ${Number(clave)+1}`:clave],resultado));
    } else if(ruta.length || datos!=null) resultado.set(JSON.stringify(ruta),{ruta:ruta.length?ruta:['Valor'],valor:datos});
    return resultado;
}
function valorLegible(campo) {
    if(!campo)return 'Sin registro';
    const valor=campo.valor;
    if(valor==null || valor==='')return 'Sin valor';
    if(typeof valor==='boolean')return valor?'Sí':'No';
    if(typeof valor==='object')return Array.isArray(valor)?'Sin elementos':'Sin campos';
    if(campo.ruta?.at(-1)==='tipo') return ({HOJA:'Hoja de servicio',CIERRE:'Entrega del trabajo',FIRMA_RECEPCION:'Confirmación de recepción',PRESUPUESTO:'Presupuesto'})[valor] || String(valor);
    return String(valor);
}
function Cambios({registro}) {
    const antes=campos(registro.valores_anteriores),despues=campos(registro.valores_nuevos);
    const diferencias=[...new Set([...antes.keys(),...despues.keys()])].filter(claveCampo=>JSON.stringify(antes.get(claveCampo)?.valor)!==JSON.stringify(despues.get(claveCampo)?.valor));
    const cambios=diferencias.filter(claveCampo=>!campoTecnico(despues.get(claveCampo)||antes.get(claveCampo)));
    return <div className="auditoria-cambios" id={`cambios-auditoria-${registro.id_auditoria}`}>
        <h3>Cambios del registro #{registro.id_registro_afectado}</h3>
        {cambios.length ? <>
            <p>{registro.valores_anteriores==null?'Datos registrados en esta acción.':`${cambios.length} ${cambios.length===1?'campo modificado':'campos modificados'}. Los campos sin cambios se omiten.`}</p>
            <div className="auditoria-campos">{cambios.map(claveCampo=><section className="auditoria-campo" key={claveCampo}>
                <h4 title={(despues.get(claveCampo)||antes.get(claveCampo)).ruta.join('.')}>{(despues.get(claveCampo)||antes.get(claveCampo)).ruta.map(legible).join(' · ')}</h4>
                <dl className="auditoria-comparacion">
                    <div><dt>Antes</dt><dd>{valorLegible(antes.get(claveCampo))}</dd></div>
                    <div><dt>Después</dt><dd>{valorLegible(despues.get(claveCampo))}</dd></div>
                </dl>
            </section>)}</div>
        </> : <p>{!antes.size && !despues.size?'No se registraron valores para esta acción; se conserva su responsable y fecha.':diferencias.length?'Solo se registraron cambios técnicos. Puedes consultarlos en el detalle inferior.':'No hay diferencias entre los valores guardados.'}</p>}
        <details className="auditoria-tecnico"><summary>Información técnica y datos originales</summary>
            <p>Auditoría #{registro.id_auditoria} · Usuario #{registro.id_usuario} · <code>{registro.accion}</code> · <code>{registro.tabla_afectada}</code> #{registro.id_registro_afectado}</p>
            <h4>Antes, datos originales</h4><pre>{JSON.stringify(registro.valores_anteriores??null,null,2)}</pre>
            <h4>Después, datos originales</h4><pre>{JSON.stringify(registro.valores_nuevos??null,null,2)}</pre>
        </details>
    </div>;
}

export default function Auditoria() {
    const [formulario, setFormulario] = useState(filtrosVacios);
    const [consulta, setConsulta] = useState({ pagina: 1, ...filtrosVacios });
    const [abiertos,setAbiertos]=useState(new Set());
    const parametros = new URLSearchParams({ pagina: consulta.pagina, limite });
    if (consulta.id_usuario) parametros.set('id_usuario', consulta.id_usuario);
    if (consulta.accion) parametros.set('accion', consulta.accion);
    const { datos, error, cargando, recargar } = useRegistro(`/api/auditoria?${parametros}`);
    const registros = datos?.registros ?? [];
    const total = datos?.total ?? 0;

    function filtrar(evento) {
        evento.preventDefault();
        setConsulta({ ...formulario, accion: formulario.accion.trim(), pagina: 1 });
        recargar();
        setAbiertos(new Set());
    }

    function limpiar() {
        setFormulario(filtrosVacios);
        setConsulta({ ...filtrosVacios, pagina: 1 });
        recargar();
        setAbiertos(new Set());
    }

    const paginas = Math.max(1, Math.ceil(total / limite));

    return (
        <section className="alpha auditoria">
            <h2>Auditoría</h2>
            <p>Consulta las acciones registradas en el sistema, desde las más recientes.</p>

            <form className="auditoria-filtros" onSubmit={filtrar}>
                <SelectorPaginado etiqueta="Responsable" ruta="/api/usuarios" campoId="id_usuario"
                    valor={formulario.id_usuario} obligatorio={false} placeholder="Todos"
                    nombre={usuario=>`${usuario.nombres} ${usuario.apellidos}${usuario.estado==='Anonimizado'?'':` (${usuario.email})`}`}
                    alCambiar={valor=>setFormulario({...formulario,id_usuario:valor})} />
                <label>Acción
                    <input value={formulario.accion} maxLength={20} placeholder="Por ejemplo: eliminar"
                        onChange={(evento) => setFormulario({ ...formulario, accion: evento.target.value })} />
                </label>
                <div className="auditoria-botones"><button type="submit" disabled={cargando}>Filtrar</button>
                <button type="button" onClick={limpiar} disabled={cargando}>Limpiar filtros</button>
                <button type="button" onClick={recargar}
                    disabled={cargando}>Actualizar</button></div>
            </form>

            {error && <p role="alert">{error.message}</p>}
            {cargando && <p role="status">Cargando registros...</p>}

            {!cargando && !error && (
                <>
                    <p>{total} registros encontrados.</p>
                    {registros.length === 0 ? <p>No hay registros para mostrar.</p> : (
                        <table className="auditoria-tabla">
                            <caption>Historial de acciones</caption>
                            <thead>
                                <tr>
                                    <th scope="col">Fecha y hora</th>
                                    <th scope="col">Responsable</th>
                                    <th scope="col">Acción</th>
                                    <th scope="col">Apartado</th>
                                    <th scope="col">Registro afectado</th>
                                    <th scope="col">Detalle del cambio</th>
                                </tr>
                            </thead>
                            <tbody>
                                {registros.map((registro) => (
                                    <Fragment key={registro.id_auditoria}><tr className="auditoria-registro">
                                        <td data-label="Fecha y hora">{registro.fecha_hora ? new Date(registro.fecha_hora).toLocaleString('es-CL', { timeZone: 'America/Santiago' }) : 'Sin fecha'}</td>
                                        <td data-label="Responsable">{[registro.nombres, registro.apellidos].filter(Boolean).join(' ') || `Usuario #${registro.id_usuario}`}</td>
                                        <td data-label="Acción"><span className="auditoria-accion">{acciones[registro.accion] || legible(registro.accion)}</span></td>
                                        <td data-label="Apartado">{apartados[registro.tabla_afectada] || legible(registro.tabla_afectada)}</td>
                                        <td data-label="Registro">#{registro.id_registro_afectado ?? 'Sin registro asociado'}</td>
                                        <td data-label="Detalle">
                                            <button type="button" aria-expanded={abiertos.has(registro.id_auditoria)} aria-controls={`cambios-auditoria-${registro.id_auditoria}`}
                                                onClick={()=>setAbiertos(actual=>{
                                                    const siguiente=new Set(actual);
                                                    if(siguiente.has(registro.id_auditoria))siguiente.delete(registro.id_auditoria);else siguiente.add(registro.id_auditoria);
                                                    return siguiente;
                                                })}>
                                                {abiertos.has(registro.id_auditoria)?'Ocultar cambios':'Ver cambios'}
                                            </button>
                                        </td>
                                    </tr>
                                    {abiertos.has(registro.id_auditoria) && <tr className="auditoria-fila-detalle"><td colSpan={6}><Cambios registro={registro} /></td></tr>}
                                    </Fragment>
                                ))}
                            </tbody>
                        </table>
                    )}
                    <nav aria-label="Páginas de auditoría">
                        <button type="button" disabled={consulta.pagina <= 1}
                            onClick={() => setConsulta({ ...consulta, pagina: consulta.pagina - 1 })}>Anterior</button>
                        <span> Página {consulta.pagina} de {paginas} </span>
                        <button type="button" disabled={consulta.pagina >= paginas}
                            onClick={() => setConsulta({ ...consulta, pagina: consulta.pagina + 1 })}>Siguiente</button>
                    </nav>
                </>
            )}
        </section>
    );
}
