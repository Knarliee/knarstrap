// Builds a portable Windows folder: dist/Knarstrap-win32-x64/Knarstrap.exe
import { cpSync, rmSync, mkdirSync, existsSync, renameSync, copyFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.dirname(fileURLToPath(import.meta.url));
const distRoot = path.join(root, 'dist', 'Knarstrap-win32-x64');
const electronDist = path.join(root, 'node_modules', 'electron', 'dist');

if (!existsSync(path.join(electronDist, 'electron.exe'))) {
  console.error('Electron is not unpacked in node_modules/electron/dist. Run npm install first.');
  process.exit(1);
}

rmSync(distRoot, { recursive: true, force: true });
mkdirSync(path.join(distRoot, 'resources', 'app'), { recursive: true });
cpSync(electronDist, distRoot, { recursive: true });
renameSync(path.join(distRoot, 'electron.exe'), path.join(distRoot, 'Knarstrap.exe'));
rmSync(path.join(distRoot, 'resources', 'default_app.asar'), { force: true });
copyFileSync(path.join(root, 'package.json'), path.join(distRoot, 'resources', 'app', 'package.json'));
cpSync(path.join(root, 'src'), path.join(distRoot, 'resources', 'app', 'src'), { recursive: true });

console.log(`Built ${distRoot}`);

// Set the app icon and details on the exe when rcedit is available.
try {
  const { createRequire } = await import('module');
  const require = createRequire(import.meta.url);
  const rceditModule = require('rcedit');
  const rcedit = rceditModule.rcedit || rceditModule.default || rceditModule;
  await rcedit(path.join(distRoot, 'Knarstrap.exe'), {
    icon: path.join(root, 'src', 'assets', 'icon.ico'),
    'version-string': {
      ProductName: 'Knarstrap',
      FileDescription: 'Knarstrap',
      CompanyName: 'Knarstrap',
      InternalName: 'Knarstrap',
      OriginalFilename: 'Knarstrap.exe',
    },
  });
  console.log('Set the Knarstrap icon on Knarstrap.exe');
} catch (e) {
  console.log('Skipped setting the exe icon:', e.message);
}
