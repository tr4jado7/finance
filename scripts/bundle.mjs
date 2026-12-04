import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const fail = (msg) => { console.error(`\n  ${msg}\n`); process.exit(1); };

if (git('status', '--porcelain', '--untracked-files=no')) fail('Há mudanças sem commit. Faça o commit antes: o pacote é gerado a partir do último commit.');
const risky = git('ls-files').split('\n').filter((f) => /^data\/|\.db(-wal|-shm)?$|(^|\/)\.env/.test(f));
if (risky.length) fail(`Arquivos com dados pessoais estão no git e iriam no pacote: ${risky.join(', ')}`);

const { version } = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const out = `bundles/finance-${version}-${new Date().toISOString().slice(0, 10)}.zip`;
fs.mkdirSync('bundles', { recursive: true });
git('archive', '--format=zip', '--prefix=finance/', '-o', out, 'HEAD');
console.log(`\n  Pacote pronto: ${out} (commit ${git('rev-parse', '--short', 'HEAD')})`);
console.log('  Quem receber: descompacte e siga o LEIA-ME.txt.\n');
