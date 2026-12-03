import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// node-gyp 12.4.0 predates tar 8's async-input API. Keep its download,
// checksum transform, filtering, warnings, and rollback intact; only adapt
// the destination of its existing stream.pipeline. Remove this migration
// when node-gyp ships support for tar 8.
const originalDestination = `              tar.extract({
                strip: 1,
                cwd: tarExtractDir,
                filter: isValid,
                onwarn
              })`;
const migratedDestination = `              async input => {
                await tar.extract({
                  input: input.iterator({ destroyOnReturn: false }),
                  strip: 1,
                  cwd: tarExtractDir,
                  filter: isValid,
                  onwarn
                })
                // tar can finish before HTTP EOF. Drain the download so the
                // existing ShaSum transform hashes every byte and flushes.
                for await (const chunk of input) { void chunk }
              }`;
const context = `            await pipeline(
              res.body,
              // content checksum
              new ShaSum((_, checksum) => {
                const filename = path.basename(release.tarballUrl).trim()
                contentShasums[filename] = checksum
                log.verbose('content checksum', filename, checksum)
              }),
`;

export function migrateNodeGypTarSource(source) {
  const normalized = source.replace(/\r\n/g, '\n');
  const original = context + originalDestination + '\n            )';
  const migrated = context + migratedDestination + '\n            )';
  const count = block => normalized.split(block).length - 1;
  if (count(migrated) === 1 && count(original) === 0) return source;
  if (count(original) !== 1 || count(migrated) !== 0) {
    throw new Error('Unsupported node-gyp tar extraction code. Review the tar 8 migration before installing dependencies.');
  }
  const output = normalized.replace(original, migrated);
  return source.includes('\r\n') ? output.replace(/\n/g, '\r\n') : output;
}

export function repairNodeGypTar(root = process.cwd()) {
  const requireFromRoot = createRequire(path.join(path.resolve(root), 'package.json'));
  const gypPackagePath = requireFromRoot.resolve('node-gyp/package.json');
  const gypPackage = JSON.parse(readFileSync(gypPackagePath, 'utf8'));
  if (gypPackage.version !== '12.4.0') {
    throw new Error(`Unsupported node-gyp ${gypPackage.version}; review the tar 8 migration before installing dependencies.`);
  }
  const requireFromGyp = createRequire(gypPackagePath);
  const tarPackage = JSON.parse(readFileSync(requireFromGyp.resolve('tar/package.json'), 'utf8'));
  const version = /^8\.(\d+)\.(\d+)$/.exec(tarPackage.version);
  if (!version || (Number(version[1]) === 0 && Number(version[2]) < 2)) {
    throw new Error(`Expected patched tar 8 (at least 8.0.2), found ${tarPackage.version}; check the tar override.`);
  }
  const installPath = path.join(path.dirname(gypPackagePath), 'lib', 'install.js');
  const source = readFileSync(installPath, 'utf8');
  const migrated = migrateNodeGypTarSource(source);
  if (migrated === source) return false;
  writeFileSync(installPath, migrated);
  return true;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log(repairNodeGypTar()
      ? 'Updated node-gyp header extraction for tar 8.'
      : 'node-gyp header extraction already supports tar 8.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
