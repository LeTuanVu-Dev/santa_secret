// GitHub Pages has no SPA fallback: serving index.html as 404.html lets deep links
// such as /santa_secret/admin load the app, which then routes client-side.
import { copyFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const outDir = process.argv[2] ?? 'dist';
const index = join(outDir, 'index.html');
if (!existsSync(index)) {
  console.error(`postbuild: ${index} not found`);
  process.exit(1);
}
copyFileSync(index, join(outDir, '404.html'));
writeFileSync(join(outDir, '.nojekyll'), '');
