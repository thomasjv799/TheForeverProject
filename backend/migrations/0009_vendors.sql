-- Vendors (#13): vendors with their status and functions, and payment
-- instalments. docs/data-model.md, "Vendors". Paid and balance are computed.

CREATE TABLE vendors (
    id           text PRIMARY KEY,
    workspace_id text NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    name         text NOT NULL,
    category     text NOT NULL,
    status       text NOT NULL DEFAULT 'researching'
                 CHECK (status IN ('researching', 'contacted', 'quote', 'booked', 'rejected')),
    quote        bigint NOT NULL DEFAULT 0 CHECK (quote >= 0),
    rating       integer CHECK (rating BETWEEN 0 AND 5),
    contact      text,
    phone        text,
    instagram    text,
    next_step    text,
    note         text,
    inclusions   text,
    deliverables text,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX vendors_workspace ON vendors (workspace_id, status);

CREATE TABLE vendor_functions (
    vendor_id   text NOT NULL REFERENCES vendors (id) ON DELETE CASCADE,
    function_id text NOT NULL REFERENCES functions (id) ON DELETE CASCADE,
    PRIMARY KEY (vendor_id, function_id)
);

CREATE TABLE vendor_payments (
    id          text PRIMARY KEY,
    vendor_id   text NOT NULL REFERENCES vendors (id) ON DELETE CASCADE,
    instalment  text,
    amount      bigint NOT NULL CHECK (amount >= 0),
    due         date NOT NULL,
    paid_on     date,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX vendor_payments_vendor ON vendor_payments (vendor_id, due);
