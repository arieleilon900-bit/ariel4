-- שיחות שלא נענו: מי התקשר, ומתי נשלחה לו הודעה בוואטסאפ (בלילה ובשבת מחכים לבוקר)
CREATE TABLE IF NOT EXISTS missed_calls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT NOT NULL,
  created_at TEXT NOT NULL,
  sent_at TEXT,
  skipped TEXT
);
CREATE INDEX IF NOT EXISTS idx_missed_calls_phone ON missed_calls(phone, created_at);
