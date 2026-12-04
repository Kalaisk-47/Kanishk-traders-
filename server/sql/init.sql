-- Kanishk Traders – Customer Credit Ledger System
-- Phase 1 PostgreSQL Schema Initialization Script

BEGIN;

-- 1. Owners table (strictly single-owner account)
CREATE TABLE IF NOT EXISTS owners (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username VARCHAR(50) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_owners_username_not_blank CHECK (char_length(trim(username)) >= 3),
    CONSTRAINT chk_owners_password_hash_not_blank CHECK (char_length(password_hash) > 0)
);

-- Enforce that at most one owner row can ever exist in the database
CREATE UNIQUE INDEX IF NOT EXISTS uq_owners_single_account
    ON owners ((true));

-- 2. Customers table (permanent customer records; soft-archived via is_active)
CREATE TABLE IF NOT EXISTS customers (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    customer_name VARCHAR(120) NOT NULL,
    phone_number VARCHAR(24) NOT NULL,
    address TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_customers_name_not_blank CHECK (char_length(trim(customer_name)) > 0),
    CONSTRAINT chk_customers_phone_not_blank CHECK (char_length(trim(phone_number)) > 0)
);

-- Non-destructive migration for existing Phase 1/2 databases
ALTER TABLE customers
    ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

-- Allow multiple customers to share a phone number (e.g., family members),
-- while preventing accidental duplicate (name + normalized phone) entries
DROP INDEX IF EXISTS uq_customers_phone_normalized;

CREATE UNIQUE INDEX IF NOT EXISTS uq_customers_name_phone_normalized
    ON customers (
        (lower(trim(customer_name))),
        (regexp_replace(trim(phone_number), '[\s\-()]', '', 'g'))
    );

-- Indexes for fast active/archived filtering and search by name or phone
CREATE INDEX IF NOT EXISTS idx_customers_is_active_id
    ON customers (is_active, id DESC);

CREATE INDEX IF NOT EXISTS idx_customers_name_lower
    ON customers ((lower(trim(customer_name))));

CREATE INDEX IF NOT EXISTS idx_customers_phone_normalized
    ON customers ((regexp_replace(trim(phone_number), '[\s\-()]', '', 'g')));

-- Automatically maintain customers.updated_at on row modifications
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_customers_updated_at ON customers;
CREATE TRIGGER trg_customers_updated_at
    BEFORE UPDATE ON customers
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

-- 3. Transactions table (append-only credit purchase & payment ledger)
CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
    transaction_type VARCHAR(10) NOT NULL,
    amount NUMERIC(12, 2) NOT NULL,
    description TEXT,
    transaction_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_transactions_type CHECK (transaction_type IN ('PURCHASE', 'PAYMENT')),
    CONSTRAINT chk_transactions_amount_positive CHECK (amount > 0)
);

-- Indexes for customer ledger history and reporting queries
CREATE INDEX IF NOT EXISTS idx_transactions_customer_date
    ON transactions (customer_id, transaction_date DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_transactions_type
    ON transactions (transaction_type);

CREATE INDEX IF NOT EXISTS idx_transactions_date
    ON transactions (transaction_date DESC);

-- Prevent overwriting previous transactions (append-only ledger integrity)
CREATE OR REPLACE FUNCTION prevent_transaction_update()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Transactions are immutable and cannot be overwritten';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_transactions_prevent_update ON transactions;
CREATE TRIGGER trg_transactions_prevent_update
    BEFORE UPDATE ON transactions
    FOR EACH ROW
    EXECUTE FUNCTION prevent_transaction_update();

COMMIT;
