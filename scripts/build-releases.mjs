// Builds portable Knarstrap downloads for Windows, Linux and macOS.
// Usage: node scripts/build-releases.mjs [--targets=win32-x64,linux-x64,darwin-x64,darwin-arm64]
//        [--downloads=docs/downloads] [--out=release] [--keep-build] [--no-checksums]
import { packager } from '@electron/packager';
import { spawnSync } from 'child_process';
import { createHash } from 'crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));

const argv = process.argv.slice(2);
function option(name, fallback) {
  const prefix = `--${name}=`;
  const hit = argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : fallback;
}

const TARGETS = {
  'win32-x64': { platform: 'win32', arch: 'x64', label: 'Windows-x64', ext: 'zip' },
  'linux-x64': { platform: 'linux', arch: 'x64', label: 'Linux-x64', ext: 'tar.gz' },
  'darwin-x64': { platform: 'darwin', arch: 'x64', label: 'macOS-x64', ext: 'zip' },
  'darwin-arm64': { platform: 'darwin', arch: 'arm64', label: 'macOS-arm64', ext: 'zip' },
};

const targets = option('targets', Object.keys(TARGETS).join(','))
  .split(',')
  .map((t) => t.trim())
  .filter(Boolean);
const outDir = path.resolve(root, option('out', 'release'));
const downloadsDir = path.resolve(root, option('downloads', 'docs/downloads'));
const keepBuild = argv.includes('--keep-build');
const noChecksums = argv.includes('--no-checksums');

for (const t of targets) {
  if (!TARGETS[t]) {
    console.error(`Unknown target "${t}". Use: ${Object.keys(TARGETS).join(', ')}`);
    process.exit(1);
  }
}

function findPython() {
  for (const cmd of process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python']) {
    const r = spawnSync(cmd, ['--version'], { stdio: 'ignore' });
    if (r.status === 0) return cmd;
  }
  throw new Error('Python 3 is needed to archive the release files.');
}

function archiveName(target) {
  const t = TARGETS[target];
  return `Knarstrap-${pkg.version}-${t.label}.${t.ext}`;
}

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

// Packager passes a relative path that starts with a slash, for example /package.json.
// Only package.json and the src folder go into the app. Everything else is ignored.
const ignoreNonReleaseFiles = (file) => {
  const rel = String(file).replace(/\\/g, '/').replace(/^\/+/, '');
  if (!rel) return false; // The project root itself must not be ignored.
  return !(rel === 'package.json' || rel === 'src' || rel.startsWith('src/'));
};

mkdirSync(outDir, { recursive: true });
mkdirSync(downloadsDir, { recursive: true });
const python = findPython();

for (const target of targets) {
  const t = TARGETS[target];
  console.log(`\n[${target}] Packaging Knarstrap ${pkg.version} for ${t.platform} ${t.arch}...`);
  const built = await packager({
    dir: root,
    name: 'Knarstrap',
    platform: t.platform,
    arch: t.arch,
    out: outDir,
    overwrite: true,
    asar: true,
    prune: false,
    appVersion: pkg.version,
    buildVersion: pkg.version,
    appBundleId: 'com.knarstrap.app',
    icon: t.platform === 'win32' ? path.join(root, 'src', 'assets', 'icon.ico') : undefined,
    win32metadata: {
      CompanyName: 'Knarstrap',
      FileDescription: 'Knarstrap',
      ProductName: 'Knarstrap',
      InternalName: 'Knarstrap',
      OriginalFilename: 'Knarstrap.exe',
    },
    ignore: ignoreNonReleaseFiles,
    quiet: true,
  });
  if (!built.length) throw new Error(`Packager made no output for ${target}.`);
  // On a Mac (for example the GitHub Actions macOS runner), ad-hoc sign the app.
  // This keeps Apple silicon macOS from rejecting the unsigned bundle. No certificate is needed.
  if (t.platform === 'darwin' && process.platform === 'darwin') {
    for (const dir of built) {
      const appPath = path.join(dir, 'Knarstrap.app');
      console.log(`[${target}] Ad-hoc signing Knarstrap.app...`);
      const sign = spawnSync('codesign', ['--force', '--deep', '--sign', '-', appPath], { stdio: 'inherit' });
      if (sign.status !== 0) throw new Error(`codesign failed for ${target}.`);
    }
  }
  for (const dir of built) {
    console.log(`[${target}] Packaged: ${path.relative(root, dir)}`);
    const archive = path.join(downloadsDir, archiveName(target));
    rmSync(archive, { force: true });
    const res = spawnSync(python, [path.join(root, 'scripts', 'archive_release.py'), dir, archive, target], {
      stdio: 'inherit',
    });
    if (res.status !== 0) throw new Error(`Archiving failed for ${target}.`);
    console.log(`[${target}] ${archiveName(target)}: ${(statSync(archive).size / 1048576).toFixed(1)} MB`);
    if (!keepBuild) rmSync(dir, { recursive: true, force: true });
  }
}

if (!noChecksums) {
  const sumsFile = path.join(downloadsDir, 'SHA256SUMS.txt');
  const sums = new Map();
  if (existsSync(sumsFile)) {
    for (const line of readFileSync(sumsFile, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^([0-9a-f]{64})\s+(.+)$/);
      if (m) sums.set(m[2], m[1]);
    }
  }
  for (const target of targets) {
    const file = path.join(downloadsDir, archiveName(target));
    if (existsSync(file)) sums.set(archiveName(target), sha256(file));
  }
  const lines = [...sums.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([name, hash]) => `${hash}  ${name}`);
  writeFileSync(sumsFile, lines.join('\n') + '\n', 'utf8');
  console.log(`\nWrote ${path.relative(root, sumsFile)}`);
}

console.log('\nRelease archives are in ' + path.relative(root, downloadsDir));
