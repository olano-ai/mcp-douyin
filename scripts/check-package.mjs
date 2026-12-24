import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

/**
 * Checks what `npm publish` would upload. Run it after `npm run build`.
 *
 * A published package is permanent, so the mistakes worth catching before a release are the ones
 * that cannot be taken back: a file that was never meant to leave the repository, a binary that
 * does not start, or a script that would run on every user's machine at install time.
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const problems = [];

// --ignore-scripts keeps prepack (the build) from writing its own output into the JSON.
const [pack] = JSON.parse(
  execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
    cwd: ROOT,
    encoding: 'utf8',
  }),
);
const files = pack.files.map((file) => file.path).sort();

const ALLOWED = [
  /^dist\/.+\.(js|d\.ts)$/,
  /^(README|CHANGELOG)\.md$/,
  /^(LICENSE|NOTICE)$/,
  /^package\.json$/,
];
for (const file of files) {
  if (!ALLOWED.some((pattern) => pattern.test(file))) problems.push(`unexpected file: ${file}`);
}
for (const required of ['README.md', 'CHANGELOG.md', 'LICENSE', 'NOTICE', 'package.json']) {
  if (!files.includes(required)) problems.push(`missing file: ${required}`);
}

for (const [name, target] of Object.entries(manifest.bin ?? {})) {
  if (!files.includes(target)) {
    problems.push(`bin "${name}" points at ${target}, which is not in the package (run the build)`);
    continue;
  }
  const firstLine = readFileSync(path.join(ROOT, target), 'utf8').split('\n', 1)[0];
  if (firstLine !== '#!/usr/bin/env node') problems.push(`bin "${name}" has no node shebang`);
}

// Installing the package must not run code. prepack runs only where the package is built.
for (const script of ['preinstall', 'install', 'postinstall', 'prepare']) {
  if (manifest.scripts?.[script]) problems.push(`package.json declares a "${script}" script`);
}

if (manifest.license !== 'MIT') problems.push(`license is ${manifest.license}, expected MIT`);

if (problems.length > 0) {
  process.stderr.write(`Package check failed:\n  ${problems.join('\n  ')}\n`);
  process.exit(1);
}

process.stdout.write(
  `Verified ${manifest.name}@${manifest.version}: ${files.length} files, ` +
    `${(pack.size / 1024).toFixed(1)} kB packed, no install scripts.\n`,
);
