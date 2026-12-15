-- =============================================================================
-- Migration 008: Variant Soft-Archive & Parent Stock Authority Sync
-- Ensures deleted variants referenced by historical stock_movements/order_items
-- stay archived (options->>'archived' = 'true') without locking has_variants=true.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.sync_product_stock_from_variants()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_pid text;
  v_sum int;
  v_cnt int;
BEGIN
  v_pid := COALESCE(NEW.product_id, OLD.product_id);

  SELECT
    count(*) FILTER (WHERE COALESCE((options->>'archived')::boolean, false) = false)::int,
    COALESCE(
      sum(
        CASE
          WHEN is_active AND COALESCE((options->>'archived')::boolean, false) = false
          THEN stock_quantity
          ELSE 0
        END
      ),
      0
    )::int
  INTO v_cnt, v_sum
  FROM public.product_variants
  WHERE product_id = v_pid;

  PERFORM set_config('app.variant_sync_active', 'true', true);
  UPDATE public.products
     SET has_variants = (v_cnt > 0),
         stock_quantity = CASE WHEN v_cnt > 0 THEN v_sum ELSE stock_quantity END
   WHERE id = v_pid;
  PERFORM set_config('app.variant_sync_active', 'false', true);

  RETURN COALESCE(NEW, OLD);
END;
$$;

REVOKE ALL ON FUNCTION public.sync_product_stock_from_variants() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_sync_variant_stock ON public.product_variants;
CREATE TRIGGER trg_sync_variant_stock
  AFTER INSERT OR UPDATE OF stock_quantity, is_active, options OR DELETE ON public.product_variants
  FOR EACH ROW EXECUTE FUNCTION public.sync_product_stock_from_variants();
