// npm run demo: serve the fixture site, scan it, open nothing, print where the report is.
import { spawn } from 'node:child_process';

import { startFixtureServer } from '../test/fixtures/serve.js';

const server = await startFixtureServer(4173);
const child = spawn(process.execPath, ['bin/site-sentinel.js', 'http://localhost:4173/', '--out', 'demo-report'], { stdio: 'inherit' });
child.on('exit', (code) => {
  server.close();
  process.exit(code ?? 0);
});
