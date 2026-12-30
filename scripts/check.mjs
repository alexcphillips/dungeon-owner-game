// Runs the typecheck, the tests and the build at the same time and prints one line each. Run before handing work back.
import { spawn } from 'node:child_process';
const jobs = { typecheck: ['tsc', '--noEmit'], tests: ['vitest', 'run', '--reporter=dot'], build: ['vite', 'build', '--logLevel', 'error'] };
const done = await Promise.all(Object.entries(jobs).map(([name, args]) => new Promise(ok => { const t = Date.now(), c = spawn('npx', args, { env: { ...process.env, FORCE_COLOR: '0' } }); let text = ''; c.stdout.on('data', d => (text += d)); c.stderr.on('data', d => (text += d)); c.on('close', code => ok({ name, code, text, s: ((Date.now() - t) / 1000).toFixed(1) })); })));
for (const j of done) { console.log(`${j.code ? 'FAIL' : 'ok  '} ${j.name.padEnd(10)} ${j.s}s`); if (j.code) console.log(j.text.slice(-3000)); }
process.exit(done.some(j => j.code) ? 1 : 0);
