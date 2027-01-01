-- Migration: 0001_init.sql
-- Bini Polo Edge E-commerce Schema (Cloudflare D1 / SQLite)

CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    style_no TEXT NOT NULL,
    name_bn TEXT NOT NULL,
    color TEXT NOT NULL,
    fabric TEXT NOT NULL,
    regular_price INTEGER NOT NULL,
    offer_price INTEGER NOT NULL,
    sizes TEXT NOT NULL,         -- JSON array
    images TEXT NOT NULL,        -- JSON object
    is_active INTEGER DEFAULT 1,
    sort_order INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS customers (
    phone TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    address TEXT DEFAULT '',
    area TEXT DEFAULT 'inside_dhaka',
    total_orders INTEGER DEFAULT 0,
    delivered_orders INTEGER DEFAULT 0,
    returned_orders INTEGER DEFAULT 0,
    is_blacklisted INTEGER DEFAULT 0,
    note TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now')),
    last_order_at TEXT
);

CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_no TEXT UNIQUE NOT NULL,
    phone TEXT NOT NULL,
    name TEXT NOT NULL,
    address TEXT NOT NULL,
    area TEXT NOT NULL,
    note TEXT DEFAULT '',
    subtotal INTEGER NOT NULL,
    delivery_fee INTEGER NOT NULL,
    discount INTEGER DEFAULT 0,
    total INTEGER NOT NULL,
    order_bump INTEGER DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING','CONFIRMED','SHIPPED','DELIVERED','RETURNED','CANCELLED')),
    courier TEXT,
    consignment_id TEXT,
    tracking_code TEXT,
    utm_source TEXT DEFAULT '',
    utm_campaign TEXT DEFAULT '',
    fbp TEXT DEFAULT '',
    fbc TEXT DEFAULT '',
    ip_hash TEXT DEFAULT '',
    user_agent TEXT DEFAULT '',
    internal_note TEXT DEFAULT '',
    event_id TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (phone) REFERENCES customers(phone)
);

CREATE INDEX IF NOT EXISTS idx_orders_phone_created ON orders(phone, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders(status, created_at);

CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    product_id TEXT NOT NULL,
    size TEXT NOT NULL,
    qty INTEGER NOT NULL,
    unit_price INTEGER NOT NULL,
    line_total INTEGER NOT NULL,
    is_upsell INTEGER DEFAULT 0,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);

CREATE TABLE IF NOT EXISTS leads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    phone TEXT NOT NULL,
    name TEXT DEFAULT '',
    address TEXT DEFAULT '',
    area TEXT DEFAULT 'inside_dhaka',
    cart TEXT DEFAULT '[]',
    utm TEXT DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'OPEN'
        CHECK (status IN ('OPEN','CONVERTED','DISCARDED')),
    note TEXT DEFAULT '',
    lead_date TEXT NOT NULL DEFAULT (date('now')),
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_phone_day ON leads(phone, lead_date);
CREATE INDEX IF NOT EXISTS idx_leads_status_created ON leads(status, created_at);

CREATE TABLE IF NOT EXISTS bulk_inquiries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company TEXT NOT NULL,
    contact_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    qty_range TEXT NOT NULL,
    colors TEXT DEFAULT '',
    message TEXT DEFAULT '',
    status TEXT DEFAULT 'NEW',
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS order_status_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    from_status TEXT,
    to_status TEXT NOT NULL,
    changed_by TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS counters (
    name TEXT PRIMARY KEY,
    value INTEGER NOT NULL DEFAULT 0
);

INSERT OR IGNORE INTO counters (name, value) VALUES ('order_seq', 0);

CREATE TABLE IF NOT EXISTS rate_limits (
    key TEXT PRIMARY KEY,
    count INTEGER NOT NULL DEFAULT 0,
    window_start INTEGER NOT NULL
);

