CREATE TABLE IF NOT EXISTS board_progress (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL,
  progress TEXT NOT NULL
);
