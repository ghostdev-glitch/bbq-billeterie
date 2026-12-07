-- PostgreSQL schema for Barbecue Party ticketing (Render / Neon / Supabase)

CREATE TABLE IF NOT EXISTS ticket_tiers (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    price_fcfa INTEGER NOT NULL,
    total_quantity INTEGER NOT NULL,
    sold_quantity INTEGER NOT NULL DEFAULT 0,
    reserved_quantity INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS orders (
    id SERIAL PRIMARY KEY,
    order_number TEXT NOT NULL UNIQUE,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    customer_email TEXT NOT NULL,
    total_amount INTEGER NOT NULL,
    payment_provider TEXT CHECK (payment_provider IN ('WAVE','ORANGE_MONEY')),
    payment_session_id TEXT,
    items_json TEXT,
    status TEXT CHECK (status IN ('PENDING','PAID','FAILED')) DEFAULT 'PENDING',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tickets (
    id SERIAL PRIMARY KEY,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    tier_id INTEGER NOT NULL REFERENCES ticket_tiers(id),
    qr_token TEXT NOT NULL UNIQUE,
    is_scanned INTEGER NOT NULL DEFAULT 0,
    scanned_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_orders_order_number ON orders (order_number);
CREATE INDEX IF NOT EXISTS idx_tickets_qr_token ON tickets (qr_token);
CREATE INDEX IF NOT EXISTS idx_tickets_order_id ON tickets (order_id);
