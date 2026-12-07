import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(process.argv[2] || join(root, 'dist'));

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZipBuffer(prefix, fileEntries) {
  const locals = [], central = [];
  let offset = 0;
  for (const file of fileEntries) {
    const data = file.bytes;
    const filename = Buffer.from(prefix + '/' + file.path);
    const crc = crc32(data);
    const header = Buffer.alloc(30);
    const entry = Buffer.alloc(46);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0x800, 6);
    header.writeUInt16LE(33, 12);
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(filename.length, 26);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(0x800, 8);
    entry.writeUInt16LE(33, 14);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(filename.length, 28);
    entry.writeUInt32LE(offset, 42);
    locals.push(header, filename, data);
    central.push(entry, filename);
    offset += header.length + filename.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(fileEntries.length, 8);
  end.writeUInt16LE(fileEntries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

function walkDirEntries(dir, base = dir, acc = []) {
  for (const item of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = join(dir, item.name);
    if (item.isDirectory()) walkDirEntries(full, base, acc);
    else if (item.isFile()) {
      acc.push({ path: relative(base, full).replaceAll('\\', '/'), bytes: readFileSync(full) });
    }
  }
  return acc;
}

const tmpStage = mkdtempSync(join(tmpdir(), 'agy-release-stage-'));
try {
  const basePkg = await import(pathToFileURL(join(root, 'lib', 'package.mjs')).href);
  const rawPayload = basePkg.collectPackage(root);
  basePkg.writePackage(rawPayload, tmpStage);
  for (const extraDir of ['companions', 'custom-patches']) {
    const srcExtra = join(root, extraDir);
    if (existsSync(srcExtra)) cpSync(srcExtra, join(tmpStage, extraDir), { recursive: true, force: true });
  }
  rmSync(join(tmpStage, 'custom-patches', 'last-patch-report.json'), { force: true });

  if (existsSync(join(tmpStage, 'custom-patches', 'apply-custom-patches.mjs'))) {
    const patcher = await import(pathToFileURL(join(tmpStage, 'custom-patches', 'apply-custom-patches.mjs')).href);
    const tmpMeta = join(tmpStage, '.patch-meta');
    mkdirSync(join(tmpMeta, 'custom-patches'), { recursive: true });
    const report = await patcher.applyCustomPatches(tmpStage, { version: rawPayload.version, dataDir: tmpMeta });
    rmSync(tmpMeta, { recursive: true, force: true });
    if (report.summary.error || report.summary.skipped) {
      throw new Error('Release build patch check failed: ' + JSON.stringify(report));
    }
  }

  const patchedPkg = await import(pathToFileURL(join(tmpStage, 'lib', 'package.mjs')).href + '');
  const bundle = patchedPkg.collectPackage(tmpStage);
  const bytes = patchedPkg.encodePackage(bundle);
  const name = patchedPkg.releaseName(bundle.version);
  const digest = patchedPkg.sha256(bytes);

  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, name), bytes);
  writeFileSync(join(out, name + '.sha256'), digest + '  ' + name + '\n');

  const coreZipName = `agy-powertools-v${bundle.version}.zip`;
  const coreEntries = bundle.files.map(f => ({ path: f.path, bytes: Buffer.from(f.data, 'base64') }));
  writeFileSync(join(out, coreZipName), buildZipBuffer(`agy-powertools-v${bundle.version}`, coreEntries));

  const companionZips = [];
  const companionsDir = join(tmpStage, 'companions');
  if (existsSync(companionsDir)) {
    for (const modName of readdirSync(companionsDir).sort()) {
      const modDir = join(companionsDir, modName);
      const manifestPath = join(modDir, 'plugin.json');
      if (!existsSync(manifestPath)) continue;
      const modVer = JSON.parse(readFileSync(manifestPath, 'utf8')).version || '1.0.0';
      const zipName = `${modName}-v${modVer}.zip`;
      writeFileSync(join(out, zipName), buildZipBuffer(modName, walkDirEntries(modDir)));
      companionZips.push(zipName);
    }
  }

  console.log(JSON.stringify({
    version: bundle.version,
    files: bundle.files.length,
    bundle: name,
    sha256: digest,
    zip: coreZipName,
    companions: companionZips
  }));
} finally {
  rmSync(tmpStage, { recursive: true, force: true });
}
