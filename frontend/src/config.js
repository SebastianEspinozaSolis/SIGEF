/*
 * Configuración del frontend: indica dónde está el backend.
 * Las llamadas de la aplicación reutilizan esta dirección para funcionar en desarrollo o al publicar.
 */

// Vite obtiene esta URL al iniciar o compilar. Si está vacía, las llamadas usan el mismo origen que la web.
export const API_URL = import.meta.env.VITE_API_URL || '';
