-- Rellena precio si el lote T2643–T2654 se cargó antes de precio_compra_31.
-- Requiere haber ejecutado alter_tbl_31_precio_compra.sql
-- En DBeaver: Alt+X.

UPDATE public.tbl_31_neumatico
   SET precio_compra_31 = 288233
 WHERE UPPER(BTRIM(cod_neumatico_31)) IN (
   'T2643', 'T2644', 'T2645', 'T2646', 'T2647', 'T2648',
   'T2649', 'T2650', 'T2651', 'T2652', 'T2653', 'T2654'
 );

SELECT cod_neumatico_31, precio_compra_31
  FROM public.tbl_31_neumatico
 WHERE UPPER(BTRIM(cod_neumatico_31)) IN (
   'T2643', 'T2644', 'T2645', 'T2646', 'T2647', 'T2648',
   'T2649', 'T2650', 'T2651', 'T2652', 'T2653', 'T2654'
 )
 ORDER BY cod_neumatico_31;
