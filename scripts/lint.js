import fs from 'fs';
import path from 'path';
import { transform } from 'esbuild';

// Recursively collect .js and .jsx files to verify syntax
function collectFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(fullPath));
    } else if (entry.name.endsWith('.js') || entry.name.endsWith('.jsx')) {
      results.push(fullPath);
    }
  }
  return results;
}

const files = [
  ...collectFiles(path.resolve('server')),
  ...collectFiles(path.resolve('client/src')),
];

let failed = false;
for (const filePath of files) {
  const code = fs.readFileSync(filePath, 'utf8');
  const loader = filePath.endsWith('.jsx') ? 'jsx' : 'js';
  try {
    await transform(code, { loader, sourcefile: filePath });
  } catch (err) {
    failed = true;
    console.error(`Syntax error in ${filePath}:`, err.message);
  }
}

if (failed) {
  process.exit(1);
}

console.log(`Lint check passed for ${files.length} JS/JSX files.`);
