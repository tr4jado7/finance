import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { exec } from 'node:child_process';
import { ZodError } from 'zod';
import { db, migrate, ROOT, HttpError, getSetting } from './db.ts';
import { runQuoteUpdate } from './investments.ts';
import { syncPluggy } from './pluggy.ts';
import { initialize } from './seed.ts';
import { refreshPipeDisplayNames, runRecurring } from './ledger.ts';
import { api } from './routes.ts';
import { authRouter, requireAuth } from './auth.ts';
import { todayISO } from '../shared/finance.ts';

const PORT = Number(process.env.PORT ?? 3737);
const HOST = '127.0.0.1';
const URL = `http://localhost:${PORT}`;
const OPEN = process.argv.includes('--open');

migrate();
refreshPipeDisplayNames();
initialize();
runRecurring(todayISO());

const app = express();
app.disable('x-powered-by');

app.use((req, res, next) => {
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host ?? '')) return res.status(403).send('Acesso permitido apenas via localhost');
  next();
});
app.use('/api', (req, _res, next) => {
  if (req.method !== 'GET' && req.headers['x-finance-app'] !== '1') return next(new HttpError(403, 'Requisição não permitida'));
  next();
});
app.use(express.json({ limit: '100mb' }));

app.use('/api/auth', authRouter);
app.use('/api', requireAuth);
app.post('/api/shutdown', (_req, res) => {
  res.json({ ok: true });
  setTimeout(shutdown, 200);
});
app.use('/api', api);
app.use('/api', (_req, res) => { res.status(404).json({ error: 'Rota não encontrada' }); });

const dist = path.join(ROOT, 'dist');
app.use(express.static(dist, {
  index: false,
  setHeaders: (res, file) => { if (file.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable'); },
}));
app.use((req, res) => {
  if (req.path.startsWith('/assets/') || path.extname(req.path)) return res.status(404).send('Arquivo não encontrado');
  const index = path.join(dist, 'index.html');
  res.setHeader('Cache-Control', 'no-cache');
  if (fs.existsSync(index)) return res.sendFile(index);
  res.status(503).send('Interface não compilada. Rode "npm run build" ou use o start.bat.');
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ZodError) return res.status(400).json({ error: err.issues[0]?.message ?? 'Dados inválidos' });
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  const msg = err instanceof Error ? err.message : String(err);
  if (/FOREIGN KEY/.test(msg)) return res.status(400).json({ error: 'Este registro está vinculado a outros dados (transações, cartões ou recorrências). Remova os vínculos antes.' });
  if (/UNIQUE constraint failed: categories/.test(msg)) return res.status(400).json({ error: 'Já existe uma categoria com esse nome' });
  if (/CHECK constraint|constraint failed/.test(msg)) return res.status(400).json({ error: 'Dados inválidos: ' + msg });
  if ((err as { type?: string })?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Arquivo ou dados em formato inválido' });
  console.error(err);
  res.status(500).json({ error: 'Erro interno. Veja o terminal para detalhes.' });
});

function openBrowser() {
  const cmd = process.platform === 'win32' ? `start "" "${URL}"` : process.platform === 'darwin' ? `open ${URL}` : `xdg-open ${URL}`;
  exec(cmd);
}

const server = app.listen(PORT, HOST, () => {
  console.log(`\n  Gestor Financeiro rodando em ${URL}`);
  console.log('  Para encerrar: feche esta janela, pressione Ctrl+C ou use Configurações > Encerrar.\n');
  if (OPEN) openBrowser();
  if (getSetting('quotes_enabled') === '1' && getSetting('quotes_auto') === '1' && new Date(getSetting('quotes_last_run') ?? 0).toLocaleDateString('sv') < todayISO())
    runQuoteUpdate().then(() => console.log('  Cotações atualizadas.'), (e) => console.log(`  Cotações não atualizadas: ${(e as Error).message}`));
  if (getSetting('pluggy_auto') === '1' && getSetting('pluggy_client_secret') && new Date(getSetting('pluggy_last_run') ?? 0).toLocaleDateString('sv') < todayISO())
    syncPluggy().then((r) => console.log(`  Meu Pluggy: ${r.accounts.reduce((s, a) => s + a.imported, 0)} lançamento(s) novo(s).`), (e) => console.log(`  Meu Pluggy não sincronizado: ${(e as Error).message}`));
});
server.on('error', (e: NodeJS.ErrnoException) => {
  if (e.code === 'EADDRINUSE') {
    console.log(`O app já está aberto em ${URL}.`);
    if (OPEN) openBrowser();
    process.exit(0);
  }
  throw e;
});

function shutdown() {
  console.log('Encerrando com segurança...');
  server.close();
  try { db.close(); } catch { }
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
