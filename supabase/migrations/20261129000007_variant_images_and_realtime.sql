-- =============================================================================
-- Migration 007: Per-Variant Image Galleries & Realtime Broadcast
-- Allows each product version (e.g. Type-C, Bluetooth, 3.5mm Cable) to own its
-- own ordered gallery of image URLs and broadcasts variant updates live.
-- =============================================================================

ALTER TABLE public.product_variants
  ADD COLUMN IF NOT EXISTS image_urls text[] NOT NULL DEFAULT '{}'::text[];

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
     WHERE pubname = 'supabase_realtime'
       AND schemaname = 'public'
       AND tablename = 'product_variants'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.product_variants;
  END IF;
END
$$;
