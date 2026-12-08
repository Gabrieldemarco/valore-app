ALTER TABLE reviews ADD COLUMN IF NOT EXISTS client_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS appointment_id INTEGER REFERENCES appointments(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_reviews_client_user ON reviews(client_user_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_reviews_client_appointment_unique
  ON reviews(appointment_id) WHERE appointment_id IS NOT NULL;
