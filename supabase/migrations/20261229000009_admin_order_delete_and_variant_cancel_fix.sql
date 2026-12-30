-- =============================================================================
-- Migration 009: Admin Order Delete RPC & Variant-Safe Order Cancellation Fix
-- 1. Allows DELETE on orders/order_items/order_events ONLY inside the audited
--    public.admin_delete_order() RPC (via transaction-local GUC).
-- 2. Makes public.set_order_status() safely handle pre-variant historical orders
--    whose order_items.variant_id is NULL even though the product now has variants.
-- 3. Adds public.admin_delete_order(p_order_id, p_restore_stock) for admins.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Update prevent_historical_delete() to allow only audited admin order deletes
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prevent_historical_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_TABLE_NAME IN ('orders', 'order_items', 'order_events')
     AND COALESCE(current_setting('app.allow_admin_order_delete', true), 'false') = 'true' THEN
    RETURN OLD;
  END IF;

  RAISE EXCEPTION 'Deletion of historical % records is prohibited; cancel or archive records instead', TG_TABLE_NAME
    USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_historical_delete() FROM PUBLIC, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Update set_order_status() with variant-safe restock & reactivation logic
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_order_status(
  p_order_id uuid,
  p_new_status public.order_status,
  p_note text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_role         text := current_setting('role', true);
  v_actor_id     uuid := auth.uid();
  v_actor_mail   text := (select auth.jwt()) ->> 'email';
  v_old_status   public.order_status;
  v_ord_num      text;
  it             record;
  v_new_bal      int;
  v_has_vars     boolean;
  v_fallback_vid text;
BEGIN
  IF v_role <> 'service_role' AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: administrator privileges required' USING ERRCODE = '42501';
  END IF;

  SELECT status, order_number INTO v_old_status, v_ord_num
    FROM public.orders
   WHERE id = p_order_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found: %', p_order_id;
  END IF;

  IF v_old_status = p_new_status THEN
    RETURN;
  END IF;

  -- Restore stock when cancelling a non-cancelled order
  IF p_new_status = 'cancelled' THEN
    FOR it IN
      SELECT oi.product_id, oi.variant_id, oi.quantity
        FROM public.order_items oi
       WHERE oi.order_id = p_order_id
       ORDER BY oi.product_id, oi.variant_id NULLS FIRST
    LOOP
      IF it.variant_id IS NOT NULL THEN
        UPDATE public.product_variants
           SET stock_quantity = stock_quantity + it.quantity
         WHERE id = it.variant_id
         RETURNING stock_quantity INTO v_new_bal;

        IF FOUND THEN
          INSERT INTO public.stock_movements (
            product_id, variant_id, quantity_delta, balance_after,
            movement_type, reference_type, reference_id, actor_id, actor_label, note
          ) VALUES (
            it.product_id, it.variant_id, it.quantity, v_new_bal,
            'order_restocked', 'order', p_order_id::text, v_actor_id,
            COALESCE(v_actor_mail, v_role), format('Order %s cancelled — restocked', v_ord_num)
          );
        END IF;
      ELSIF it.product_id IS NOT NULL THEN
        SELECT has_variants INTO v_has_vars
          FROM public.products
         WHERE id = it.product_id
           FOR UPDATE;

        IF NOT FOUND THEN
          CONTINUE;
        END IF;

        IF v_has_vars THEN
          v_fallback_vid := NULL;
          SELECT id INTO v_fallback_vid
            FROM public.product_variants
           WHERE product_id = it.product_id
             AND is_active = true
             AND COALESCE((options->>'archived')::boolean, false) = false
           ORDER BY position ASC, id ASC
           LIMIT 1;

          IF v_fallback_vid IS NOT NULL THEN
            UPDATE public.product_variants
               SET stock_quantity = stock_quantity + it.quantity
             WHERE id = v_fallback_vid
             RETURNING stock_quantity INTO v_new_bal;

            IF FOUND THEN
              INSERT INTO public.stock_movements (
                product_id, variant_id, quantity_delta, balance_after,
                movement_type, reference_type, reference_id, actor_id, actor_label, note
              ) VALUES (
                it.product_id, v_fallback_vid, it.quantity, v_new_bal,
                'order_restocked', 'order', p_order_id::text, v_actor_id,
                COALESCE(v_actor_mail, v_role),
                format('Order %s cancelled — restocked to default variant (pre-variant order)', v_ord_num)
              );
            END IF;
          END IF;
        ELSE
          UPDATE public.products
             SET stock_quantity = stock_quantity + it.quantity
           WHERE id = it.product_id
           RETURNING stock_quantity INTO v_new_bal;

          IF FOUND THEN
            INSERT INTO public.stock_movements (
              product_id, variant_id, quantity_delta, balance_after,
              movement_type, reference_type, reference_id, actor_id, actor_label, note
            ) VALUES (
              it.product_id, NULL, it.quantity, v_new_bal,
              'order_restocked', 'order', p_order_id::text, v_actor_id,
              COALESCE(v_actor_mail, v_role), format('Order %s cancelled — restocked', v_ord_num)
            );
          END IF;
        END IF;
      END IF;
    END LOOP;
  -- Re-reserve stock if un-cancelling an order back to an active status
  ELSIF v_old_status = 'cancelled' THEN
    FOR it IN
      SELECT oi.product_id, oi.variant_id, oi.quantity, oi.name
        FROM public.order_items oi
       WHERE oi.order_id = p_order_id
       ORDER BY oi.product_id, oi.variant_id NULLS FIRST
    LOOP
      IF it.variant_id IS NOT NULL THEN
        UPDATE public.product_variants
           SET stock_quantity = stock_quantity - it.quantity
         WHERE id = it.variant_id AND stock_quantity >= it.quantity
         RETURNING stock_quantity INTO v_new_bal;

        IF NOT FOUND THEN
          RAISE EXCEPTION 'Insufficient variant stock to reactivate order for "%"', it.name;
        END IF;

        INSERT INTO public.stock_movements (
          product_id, variant_id, quantity_delta, balance_after,
          movement_type, reference_type, reference_id, actor_id, actor_label, note
        ) VALUES (
          it.product_id, it.variant_id, -it.quantity, v_new_bal,
          'order_reserved', 'order', p_order_id::text, v_actor_id,
          COALESCE(v_actor_mail, v_role), format('Order %s reactivated', v_ord_num)
        );
      ELSIF it.product_id IS NOT NULL THEN
        SELECT has_variants INTO v_has_vars
          FROM public.products
         WHERE id = it.product_id
           FOR UPDATE;

        IF NOT FOUND THEN
          CONTINUE;
        END IF;

        IF v_has_vars THEN
          v_fallback_vid := NULL;
          SELECT id INTO v_fallback_vid
            FROM public.product_variants
           WHERE product_id = it.product_id
             AND is_active = true
             AND COALESCE((options->>'archived')::boolean, false) = false
             AND stock_quantity >= it.quantity
           ORDER BY position ASC, id ASC
           LIMIT 1;

          IF v_fallback_vid IS NULL THEN
            RAISE EXCEPTION 'Insufficient variant stock to reactivate order for "%"', it.name;
          END IF;

          UPDATE public.product_variants
             SET stock_quantity = stock_quantity - it.quantity
           WHERE id = v_fallback_vid AND stock_quantity >= it.quantity
           RETURNING stock_quantity INTO v_new_bal;

          IF NOT FOUND THEN
            RAISE EXCEPTION 'Insufficient variant stock to reactivate order for "%"', it.name;
          END IF;

          INSERT INTO public.stock_movements (
            product_id, variant_id, quantity_delta, balance_after,
            movement_type, reference_type, reference_id, actor_id, actor_label, note
          ) VALUES (
            it.product_id, v_fallback_vid, -it.quantity, v_new_bal,
            'order_reserved', 'order', p_order_id::text, v_actor_id,
            COALESCE(v_actor_mail, v_role),
            format('Order %s reactivated (default variant)', v_ord_num)
          );
        ELSE
          UPDATE public.products
             SET stock_quantity = stock_quantity - it.quantity
           WHERE id = it.product_id AND stock_quantity >= it.quantity
           RETURNING stock_quantity INTO v_new_bal;

          IF NOT FOUND THEN
            RAISE EXCEPTION 'Insufficient stock to reactivate order for "%"', it.name;
          END IF;

          INSERT INTO public.stock_movements (
            product_id, variant_id, quantity_delta, balance_after,
            movement_type, reference_type, reference_id, actor_id, actor_label, note
          ) VALUES (
            it.product_id, NULL, -it.quantity, v_new_bal,
            'order_reserved', 'order', p_order_id::text, v_actor_id,
            COALESCE(v_actor_mail, v_role), format('Order %s reactivated', v_ord_num)
          );
        END IF;
      END IF;
    END LOOP;
  END IF;

  UPDATE public.orders
     SET status       = p_new_status,
         confirmed_at = CASE WHEN p_new_status = 'confirmed' THEN COALESCE(confirmed_at, now()) ELSE confirmed_at END,
         fulfilled_at = CASE WHEN p_new_status = 'fulfilled' THEN COALESCE(fulfilled_at, now()) ELSE fulfilled_at END,
         cancelled_at = CASE WHEN p_new_status = 'cancelled' THEN now() ELSE cancelled_at END
   WHERE id = p_order_id;

  INSERT INTO public.order_events (order_id, from_status, to_status, actor_id, actor_label, note)
  VALUES (
    p_order_id, v_old_status, p_new_status, v_actor_id,
    COALESCE(v_actor_mail, CASE WHEN v_role = 'service_role' THEN 'server' ELSE 'admin' END),
    p_note
  );

  INSERT INTO public.admin_audit_log (actor_id, actor_email, action, entity, entity_id, details)
  VALUES (
    v_actor_id, v_actor_mail, 'order.status_changed', 'order', p_order_id::text,
    jsonb_build_object('from', v_old_status, 'to', p_new_status, 'note', p_note)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_order_status(uuid, public.order_status, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_order_status(uuid, public.order_status, text) TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. Audited Admin Order Deletion RPC (Admin / Service Role Only)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_delete_order(
  p_order_id uuid,
  p_restore_stock boolean DEFAULT true
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_role         text := current_setting('role', true);
  v_actor_id     uuid := auth.uid();
  v_actor_mail   text := (select auth.jwt()) ->> 'email';
  v_ord          public.orders%ROWTYPE;
  v_items_json   jsonb;
  it             record;
  v_new_bal      int;
  v_has_vars     boolean;
  v_fallback_vid text;
  v_restored     boolean := false;
BEGIN
  IF v_role <> 'service_role' AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: administrator privileges required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_ord
    FROM public.orders
   WHERE id = p_order_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found: %', p_order_id;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'productId', oi.product_id,
        'variantId', oi.variant_id,
        'variantTitle', oi.variant_title,
        'name', oi.name,
        'quantity', oi.quantity,
        'unitPrice', oi.unit_price
      )
      ORDER BY oi.id
    ),
    '[]'::jsonb
  )
  INTO v_items_json
  FROM public.order_items oi
  WHERE oi.order_id = p_order_id;

  IF COALESCE(p_restore_stock, true) AND v_ord.status <> 'cancelled' THEN
    v_restored := true;
    FOR it IN
      SELECT oi.product_id, oi.variant_id, oi.quantity
        FROM public.order_items oi
       WHERE oi.order_id = p_order_id
       ORDER BY oi.product_id, oi.variant_id NULLS FIRST
    LOOP
      IF it.variant_id IS NOT NULL THEN
        UPDATE public.product_variants
           SET stock_quantity = stock_quantity + it.quantity
         WHERE id = it.variant_id
         RETURNING stock_quantity INTO v_new_bal;

        IF FOUND THEN
          INSERT INTO public.stock_movements (
            product_id, variant_id, quantity_delta, balance_after,
            movement_type, reference_type, reference_id, actor_id, actor_label, note
          ) VALUES (
            it.product_id, it.variant_id, it.quantity, v_new_bal,
            'order_restocked', 'order', p_order_id::text, v_actor_id,
            COALESCE(v_actor_mail, v_role), format('Order %s deleted — restocked', v_ord.order_number)
          );
        END IF;
      ELSIF it.product_id IS NOT NULL THEN
        SELECT has_variants INTO v_has_vars
          FROM public.products
         WHERE id = it.product_id
           FOR UPDATE;

        IF NOT FOUND THEN
          CONTINUE;
        END IF;

        IF v_has_vars THEN
          v_fallback_vid := NULL;
          SELECT id INTO v_fallback_vid
            FROM public.product_variants
           WHERE product_id = it.product_id
             AND is_active = true
             AND COALESCE((options->>'archived')::boolean, false) = false
           ORDER BY position ASC, id ASC
           LIMIT 1;

          IF v_fallback_vid IS NOT NULL THEN
            UPDATE public.product_variants
               SET stock_quantity = stock_quantity + it.quantity
             WHERE id = v_fallback_vid
             RETURNING stock_quantity INTO v_new_bal;

            IF FOUND THEN
              INSERT INTO public.stock_movements (
                product_id, variant_id, quantity_delta, balance_after,
                movement_type, reference_type, reference_id, actor_id, actor_label, note
              ) VALUES (
                it.product_id, v_fallback_vid, it.quantity, v_new_bal,
                'order_restocked', 'order', p_order_id::text, v_actor_id,
                COALESCE(v_actor_mail, v_role),
                format('Order %s deleted — restocked to default variant (pre-variant order)', v_ord.order_number)
              );
            END IF;
          END IF;
        ELSE
          UPDATE public.products
             SET stock_quantity = stock_quantity + it.quantity
           WHERE id = it.product_id
           RETURNING stock_quantity INTO v_new_bal;

          IF FOUND THEN
            INSERT INTO public.stock_movements (
              product_id, variant_id, quantity_delta, balance_after,
              movement_type, reference_type, reference_id, actor_id, actor_label, note
            ) VALUES (
              it.product_id, NULL, it.quantity, v_new_bal,
              'order_restocked', 'order', p_order_id::text, v_actor_id,
              COALESCE(v_actor_mail, v_role), format('Order %s deleted — restocked', v_ord.order_number)
            );
          END IF;
        END IF;
      END IF;
    END LOOP;
  END IF;

  INSERT INTO public.admin_audit_log (actor_id, actor_email, action, entity, entity_id, details)
  VALUES (
    v_actor_id,
    v_actor_mail,
    'order.deleted',
    'order',
    p_order_id::text,
    jsonb_build_object(
      'orderNumber', v_ord.order_number,
      'status', v_ord.status,
      'customerName', v_ord.customer_name,
      'contact', v_ord.contact,
      'subtotal', v_ord.subtotal,
      'grandTotal', v_ord.grand_total,
      'restoredStock', v_restored,
      'items', v_items_json
    )
  );

  PERFORM set_config('app.allow_admin_order_delete', 'true', true);
  DELETE FROM public.order_events WHERE order_id = p_order_id;
  DELETE FROM public.order_items  WHERE order_id = p_order_id;
  DELETE FROM public.orders       WHERE id = p_order_id;
  PERFORM set_config('app.allow_admin_order_delete', 'false', true);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_order(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_order(uuid, boolean) TO authenticated, service_role;
