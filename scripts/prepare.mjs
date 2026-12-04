import { execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

process.chdir(path.resolve(import.meta.dirname, '..'));

function hashOf(inputs) {
  const h = crypto.createHash('sha1');
  const walk = (p) => {
    if (!fs.existsSync(p)) return;
    if (fs.statSync(p).isDirectory()) for (const f of fs.readdirSync(p).sort()) walk(path.join(p, f));
    else h.update(p.replaceAll('\\', '/')).update(fs.readFileSync(p));
  };
  inputs.forEach(walk);
  return h.digest('hex');
}

function step(stamp, inputs, message, cmd) {
  const hash = hashOf(inputs);
  if (fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8') === hash) return;
  console.log(`  ${message}`);
  execSync(cmd, { stdio: 'inherit' });
  fs.writeFileSync(stamp, hash);
}

const vers = (v) => String(v).split('.').map(Number);
const newer = (a, b) => { const [x, y] = [vers(a), vers(b)]; for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };

function autoUpdateOff() {
  const file = path.join(process.env.FINANCE_DATA_DIR ?? 'data', 'finance.db');
  if (!fs.existsSync(file)) return false;
  try {
    const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
    const db = new DatabaseSync(file, { readOnly: true });
    try { return db.prepare("SELECT value FROM app_settings WHERE key = 'auto_update'").get()?.value === '0'; } finally { db.close(); }
  } catch { return false; }
}

async function update() {
  if (fs.existsSync('.git') || autoUpdateOff()) return;
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  const repo = String(pkg.repository?.url ?? '').match(/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?$/)?.[1];
  const base = process.env.FINANCAS_ATUALIZACAO_URL;
  if (!repo && !base) return;
  const urls = base ? [`${base}/package.json`, `${base}/main.tar.gz`]
    : [`https://raw.githubusercontent.com/${repo}/main/package.json`, `https://codeload.github.com/${repo}/tar.gz/refs/heads/main`];
  let remote;
  try { remote = await (await fetch(urls[0], { signal: AbortSignal.timeout(5000) })).json(); } catch { return; }
  if (remote?.name !== pkg.name || !newer(remote.version, pkg.version)) return;

  console.log(`  Atualizando da versão ${pkg.version} para a ${remote.version}...`);
  const work = path.resolve('.update'), novo = path.join(work, 'new'), anterior = path.join(work, 'previous');
  fs.rmSync(work, { recursive: true, force: true });
  fs.mkdirSync(novo, { recursive: true });
  const res = await fetch(urls[1], { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`download falhou (${res.status})`);
  fs.writeFileSync(path.join(work, 'new.tar.gz'), Buffer.from(await res.arrayBuffer()));
  execSync('tar -xzf ../new.tar.gz', { cwd: novo, stdio: 'ignore' });
  const [top] = fs.readdirSync(novo);
  const src = path.join(novo, top);
  const got = JSON.parse(fs.readFileSync(path.join(src, 'package.json'), 'utf8'));
  if (got.name !== pkg.name || !fs.existsSync(path.join(src, 'server', 'index.ts'))) throw new Error('pacote baixado inválido');

  const KEEP = new Set(['data', 'node_modules', 'dist', '.update', '.git']);
  fs.mkdirSync(anterior);
  const moved = [], added = [];
  try {
    for (const name of fs.readdirSync(src)) {
      if (KEEP.has(name)) continue;
      if (fs.existsSync(name)) { fs.renameSync(name, path.join(anterior, name)); moved.push(name); }
      fs.renameSync(path.join(src, name), name);
      added.push(name);
    }
  } catch (e) {
    for (const name of added) fs.rmSync(name, { recursive: true, force: true });
    for (const name of moved) fs.renameSync(path.join(anterior, name), name);
    throw e;
  }
  fs.rmSync(novo, { recursive: true, force: true });
  fs.rmSync(path.join(work, 'new.tar.gz'), { force: true });
  console.log(`  Atualizado para a versão ${got.version}. A anterior ficou em .update/previous.`);
}

try {
  await update();
} catch (e) {
  console.error(`  Não foi possível atualizar agora (${e.message}). Continuando na versão atual.`);
}

try {
  step('node_modules/.finance-deps', ['package-lock.json'], 'Instalando dependências (na primeira vez ou após atualizar; requer internet)...', 'npm install --no-fund --no-audit');
  step('dist/.finance-build', ['src', 'shared', 'package-lock.json', 'vite.config.ts'], 'Preparando a interface...', 'npm run build');
} catch {
  console.error('\n  Não foi possível preparar o app. Veja a mensagem acima (falta de internet?) e tente de novo.\n');
  process.exit(1);
}
