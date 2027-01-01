-- Migration: 0006_update_pricing_350.sql
-- Update polo shirt prices to 350 BDT offer / 550 BDT regular

UPDATE products
SET regular_price = 550,
    offer_price = 350
WHERE id IN ('bini-polo-olive-brown', 'bini-polo-off-white', 'bini-polo-white-melange');
