// Writes docs/privacy-policy.md from constants/privacyPolicy.ts (the in-app copy is the source).
// Usage: node scripts/export-privacy-policy.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(root, 'constants/privacyPolicy.ts'), 'utf8');
const m = /export const PRIVACY_POLICY = `([\s\S]*?)`;/.exec(src);
if (!m) throw new Error('PRIVACY_POLICY not found');
fs.writeFileSync(path.join(root, 'docs/privacy-policy.md'), m[1]);
console.log('Wrote docs/privacy-policy.md');
