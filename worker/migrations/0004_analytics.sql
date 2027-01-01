-- Migration: 0004_analytics.sql
-- Lightweight first-party visitor & UTM source tracking (chatgpt.com, facebook, direct, etc.)

CREATE TABLE IF NOT EXISTS page_visits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    path TEXT NOT NULL DEFAULT '/',
    utm_source TEXT NOT NULL DEFAULT 'direct',
    utm_medium TEXT DEFAULT '',
    utm_campaign TEXT DEFAULT '',
    referrer TEXT DEFAULT '',
    ip_hash TEXT DEFAULT '',
    visit_date TEXT NOT NULL DEFAULT (date('now')),
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_visits_source_date ON page_visits(utm_source, visit_date);
CREATE INDEX IF NOT EXISTS idx_visits_date ON page_visits(visit_date);

