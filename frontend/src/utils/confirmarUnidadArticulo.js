import { api } from '../api/cliente';
import { nombreUnidad } from './movimientos';

// Consulta el historial actual antes de confirmar; cancelar conserva lo escrito en el formulario.
export async function confirmarPrimerMovimiento(identificadores) {
    const articulos = await Promise.all([...new Set(identificadores.map(Number))].map(id => api(`/api/articulos/${id}`)));
    const sinMovimientos = articulos.filter(articulo => !articulo.tiene_movimientos);
    if (!sinMovimientos.length) return true;
    const unidades = sinMovimientos.map(articulo => `${articulo.nombre}: ${nombreUnidad(articulo.unidad_medida)} (${articulo.unidad_medida})`).join('\n');
    return window.confirm(`Verifica la unidad de medida antes del primer movimiento:\n\n${unidades}\n\nDespués de registrar este movimiento no podrás modificar la unidad de estos artículos. ¿Deseas continuar?`);
}
