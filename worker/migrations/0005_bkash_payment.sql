-- Migration: 0005_bkash_payment.sql
-- Manual bKash payment fields on orders

ALTER TABLE orders ADD COLUMN payment_method TEXT NOT NULL DEFAULT 'cod';
ALTER TABLE orders ADD COLUMN bkash_number TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN bkash_trx_id TEXT NOT NULL DEFAULT '';

