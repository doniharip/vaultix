/** Jangan mengubah isi yang sudah pernah dipakai. Untuk mengubah tabel, tambahkan daftar baru di akhir. */
export const MIGRATIONS: string[][] = [
  [
    `CREATE TABLE users (
      wallet text PRIMARY KEY,
      name text NOT NULL,
      bio text NOT NULL,
      is_freelancer boolean NOT NULL,
      is_seller boolean NOT NULL,
      skills jsonb NOT NULL,
      portfolio text NOT NULL,
      whatsapp text NOT NULL,
      other_contact text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE nonces (nonce text PRIMARY KEY, expires_at bigint NOT NULL)`,
    // Hanya hash token yang disimpan, jadi isi database tidak bisa dipakai untuk masuk sebagai orang lain.
    `CREATE TABLE sessions (token_hash text PRIMARY KEY, wallet text NOT NULL, expires_at bigint NOT NULL)`,
    `CREATE TABLE agreements (
      id text PRIMARY KEY,
      freelancer text NOT NULL,
      client text NOT NULL,
      category text NOT NULL,
      deliverable text NOT NULL,
      notes text NOT NULL,
      price numeric(39) NOT NULL,
      duration bigint NOT NULL,
      terms_json text NOT NULL,
      terms_hash text NOT NULL,
      created_at bigint NOT NULL,
      review text,
      UNIQUE (freelancer, terms_hash)
    )`,
    `CREATE INDEX agreements_client ON agreements (client)`,
    // Tiga tabel berikut hanya salinan dari blockchain dan bisa dibaca ulang kapan saja.
    `CREATE TABLE orders (
      id bigint PRIMARY KEY,
      freelancer text NOT NULL,
      client text NOT NULL,
      price numeric(39) NOT NULL,
      paid_to_freelancer numeric(39) NOT NULL,
      duration bigint NOT NULL,
      fee_bps int NOT NULL,
      status text NOT NULL,
      stars int NOT NULL,
      fund_by bigint NOT NULL,
      deadline bigint NOT NULL,
      review_deadline bigint NOT NULL,
      disputed_at bigint NOT NULL,
      ended_at bigint NOT NULL,
      terms_hash text NOT NULL
    )`,
    `CREATE TABLE options (
      id bigint PRIMARY KEY,
      freelancer text NOT NULL,
      seller text NOT NULL,
      status text NOT NULL,
      strike numeric(39) NOT NULL,
      premium numeric(39) NOT NULL,
      notional numeric(39) NOT NULL,
      locked numeric(78) NOT NULL,
      expiry bigint NOT NULL,
      pending_expiry bigint NOT NULL,
      pending_premium numeric(39) NOT NULL
    )`,
    `CREATE TABLE events (
      seq bigserial PRIMARY KEY,
      key text NOT NULL UNIQUE,
      order_id bigint NOT NULL,
      name text NOT NULL,
      args jsonb NOT NULL,
      tx_hash text NOT NULL,
      block bigint NOT NULL
    )`,
    `CREATE INDEX events_order ON events (order_id, seq)`,
    `CREATE TABLE evidence (
      id text PRIMARY KEY,
      order_id bigint NOT NULL,
      uploader text NOT NULL,
      mime text NOT NULL,
      hash text NOT NULL,
      data bytea NOT NULL,
      created_at bigint NOT NULL
    )`,
    `CREATE INDEX evidence_order ON evidence (order_id, created_at)`,
    `CREATE TABLE reasons (order_id bigint NOT NULL, hash text NOT NULL, text text NOT NULL, PRIMARY KEY (order_id, hash))`,
    `CREATE TABLE notifications (
      seq bigserial PRIMARY KEY,
      id text NOT NULL UNIQUE,
      wallet text NOT NULL,
      order_id bigint NOT NULL,
      text text NOT NULL,
      created_at bigint NOT NULL,
      read boolean NOT NULL
    )`,
    `CREATE INDEX notifications_wallet ON notifications (wallet, seq DESC)`,
    `CREATE TABLE meta (key text PRIMARY KEY, value text NOT NULL)`,
  ],
];
