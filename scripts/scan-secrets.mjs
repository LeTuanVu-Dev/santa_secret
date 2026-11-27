// Fails if tracked (or about-to-be-committed) files contain likely secrets.
// Usage: npm run scan:secrets
import { execSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';

const RULES = [
  { name: 'Supabase secret key', re: /sb_secret_[A-Za-z0-9_-]{10,}/ },
  { name: 'JWT (possible service_role / anon key)', re: /eyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/ },
  { name: 'service role key assignment', re: /SERVICE_ROLE_KEY\s*[=:]\s*['"]?[A-Za-z0-9._-]{20,}/ },
  { name: 'private key block', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'GitHub token', re: /\bgh[pousr]_[A-Za-z0-9]{30,}/ },
  { name: 'Supabase access token', re: /\bsbp_[a-f0-9]{30,}/ },
  { name: 'hardcoded password', re: /\bpassword\s*[:=]\s*['"][^'"\s]{6,}['"]/i },
];
const FORBIDDEN_FILES = [/(^|\/)\.env(\.|$)(?!example$)/, /\.pem$/, /\.key$/, /credentials.*\.json$/i];

let files;
try {
  files = execSync('git ls-files --cached --others --exclude-standard', { encoding: 'utf8' }).split('\n').filter(Boolean);
} catch {
  console.error('scan-secrets: not a git repository');
  process.exit(1);
}

const problems = [];
for (const file of files) {
  if (FORBIDDEN_FILES.some((re) => re.test(file))) problems.push(`${file}: forbidden file type`);
  if (file.startsWith('node_modules/') || file === 'package-lock.json' || file === 'scripts/scan-secrets.mjs') continue;
  let st;
  try {
    st = statSync(file);
  } catch {
    continue;
  }
  if (st.size > 2_000_000) continue;
  const text = readFileSync(file, 'utf8');
  for (const { name, re } of RULES) {
    const m = text.match(re);
    if (m) problems.push(`${file}: ${name} (${m[0].slice(0, 12)}…)`);
  }
}

if (problems.length) {
  console.error('Possible secrets found:\n  ' + problems.join('\n  '));
  process.exit(1);
}
console.warn(`scan-secrets: ${files.length} files clean`);
