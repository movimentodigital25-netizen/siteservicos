CREATE TABLE IF NOT EXISTS diagnosticos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  criado_em TEXT NOT NULL DEFAULT (datetime('now')),
  nome TEXT, whatsapp TEXT, instagram TEXT, especialidade TEXT, metodo TEXT,
  origem TEXT, trava TEXT, prioridade TEXT, investimento TEXT, periodo TEXT,
  status TEXT NOT NULL DEFAULT 'novo'
);
