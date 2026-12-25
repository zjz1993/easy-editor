CREATE TABLE IF NOT EXISTS accounts (
    username VARCHAR(24) PRIMARY KEY,
    password_hash VARCHAR(100) NOT NULL
);

CREATE TABLE IF NOT EXISTS documents (
    id UUID PRIMARY KEY,
    title VARCHAR(256) NOT NULL DEFAULT '',
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS updates (
    seq BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    document_id UUID NOT NULL REFERENCES documents(id),
    update_id UUID NOT NULL,
    payload BLOB NOT NULL,
    UNIQUE (document_id, update_id)
);
CREATE INDEX IF NOT EXISTS replay_order ON updates(document_id, seq);
