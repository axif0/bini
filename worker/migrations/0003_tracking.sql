-- Migration: 0003_tracking.sql
-- Store fbclid, landing_slug, and landing_url on every order

ALTER TABLE orders ADD COLUMN fbclid TEXT DEFAULT '';
ALTER TABLE orders ADD COLUMN landing_slug TEXT DEFAULT '';
ALTER TABLE orders ADD COLUMN landing_url TEXT DEFAULT '';

