import type { Db } from './db.ts'

export { semear } from './semente.ts'

/** O XML é a verdade; as outras colunas são índice, refeito a cada importação. */
export function criarTabelas(db: Db) {
  db.exec(`
CREATE TABLE IF NOT EXISTS empresa (cnpj TEXT PRIMARY KEY CHECK (length(cnpj) = 14), nome TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS nota (
  id INTEGER PRIMARY KEY, chave TEXT NOT NULL UNIQUE CHECK (length(chave) = 44),
  tipo TEXT NOT NULL CHECK (tipo IN ('nfe', 'nfce', 'cte')), modelo TEXT NOT NULL, serie INTEGER NOT NULL, numero INTEGER NOT NULL,
  emissao TEXT NOT NULL, mes TEXT NOT NULL, entrada INTEGER NOT NULL CHECK (entrada IN (0, 1)), natureza TEXT NOT NULL,
  emit_doc TEXT NOT NULL, emit_nome TEXT NOT NULL, dest_doc TEXT, dest_nome TEXT, dest_uf TEXT, tomador TEXT,
  total INTEGER NOT NULL, icms INTEGER NOT NULL, autorizacao TEXT NOT NULL CHECK (autorizacao IN ('autorizada', 'sem_protocolo', 'nao_autorizada')),
  busca TEXT NOT NULL, xml TEXT NOT NULL, importada_em TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS nota_mes ON nota (mes, emissao);
CREATE INDEX IF NOT EXISTS nota_numero ON nota (emit_doc, modelo, serie, numero);
CREATE TABLE IF NOT EXISTS item (
  nota_id INTEGER NOT NULL REFERENCES nota (id) ON DELETE CASCADE, n INTEGER NOT NULL, cfop TEXT NOT NULL,
  valor INTEGER NOT NULL, base_icms INTEGER NOT NULL, icms INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS item_nota ON item (nota_id);
CREATE INDEX IF NOT EXISTS item_cfop ON item (cfop);
CREATE TABLE IF NOT EXISTS achado (
  nota_id INTEGER NOT NULL REFERENCES nota (id) ON DELETE CASCADE, codigo TEXT NOT NULL,
  gravidade TEXT NOT NULL CHECK (gravidade IN ('erro', 'aviso')), detalhe TEXT NOT NULL, PRIMARY KEY (nota_id, codigo));
CREATE TABLE IF NOT EXISTS citacao (nota_id INTEGER NOT NULL REFERENCES nota (id) ON DELETE CASCADE, chave TEXT NOT NULL, PRIMARY KEY (nota_id, chave));
CREATE INDEX IF NOT EXISTS citacao_chave ON citacao (chave);
-- Sem chave estrangeira para nota: o evento pode chegar antes do XML dela.
CREATE TABLE IF NOT EXISTS evento (
  id INTEGER PRIMARY KEY, chave TEXT NOT NULL, codigo TEXT NOT NULL, seq INTEGER NOT NULL, em TEXT NOT NULL, descricao TEXT NOT NULL,
  texto TEXT NOT NULL, registrado INTEGER NOT NULL CHECK (registrado IN (0, 1)), protocolo TEXT, xml TEXT NOT NULL, UNIQUE (chave, codigo, seq));
CREATE TABLE IF NOT EXISTS inutilizacao (
  id INTEGER PRIMARY KEY, cnpj TEXT NOT NULL, ano TEXT NOT NULL, modelo TEXT NOT NULL, serie INTEGER NOT NULL, ini INTEGER NOT NULL, fim INTEGER NOT NULL,
  justificativa TEXT NOT NULL, registrada INTEGER NOT NULL CHECK (registrada IN (0, 1)), protocolo TEXT, em TEXT, xml TEXT NOT NULL,
  CHECK (fim >= ini), UNIQUE (cnpj, ano, modelo, serie, ini, fim));
CREATE TABLE IF NOT EXISTS ciencia (alvo TEXT PRIMARY KEY, motivo TEXT NOT NULL, em TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS importacao (
  id INTEGER PRIMARY KEY, lote TEXT NOT NULL, em TEXT NOT NULL, arquivo TEXT NOT NULL,
  situacao TEXT NOT NULL CHECK (situacao IN ('nova', 'atualizada', 'evento', 'inutilizacao', 'repetida', 'conflito', 'recusada')),
  mensagem TEXT NOT NULL, chave TEXT);
CREATE INDEX IF NOT EXISTS importacao_lote ON importacao (lote);
CREATE VIEW IF NOT EXISTS nota_v AS SELECT n.*,
  CASE WHEN EXISTS (SELECT 1 FROM evento e WHERE e.chave = n.chave AND e.registrado = 1 AND e.codigo IN ('110111', '110112')) THEN 'cancelada' ELSE n.autorizacao END AS situacao,
  CASE WHEN n.tipo = 'cte' AND n.emit_doc NOT IN (SELECT cnpj FROM empresa) THEN CASE WHEN n.tomador IN (SELECT cnpj FROM empresa) THEN 'frete' ELSE 'terceiros' END
    WHEN n.emit_doc IN (SELECT cnpj FROM empresa) THEN CASE n.entrada WHEN 1 THEN 'entrada' ELSE 'saida' END
    WHEN n.dest_doc IN (SELECT cnpj FROM empresa) THEN 'entrada' ELSE 'terceiros' END AS direcao
FROM nota n;`)
}
