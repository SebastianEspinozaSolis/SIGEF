-- Ejecutar completo en SQL Editor de Supabase ANTES de desplegar la anonimización.
-- Solo amplía los estados permitidos. No anonimiza usuarios ni elimina datos.
-- NO ejecutar schema.sql: ese archivo recrea el modelo completo.
BEGIN;
SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '60s';
ALTER TABLE public.usuario DROP CONSTRAINT IF EXISTS usuario_estado_check;
ALTER TABLE public.usuario ADD CONSTRAINT usuario_estado_check
    CHECK (estado IN ('Activo', 'Inactivo', 'Anonimizado'));
COMMENT ON COLUMN public.usuario.estado IS
    'Activo permite acceso; Inactivo bloquea temporalmente; Anonimizado es una baja irreversible con identificación retirada.';
COMMIT;

SELECT estado, COUNT(*) AS cantidad FROM public.usuario GROUP BY estado ORDER BY estado;
