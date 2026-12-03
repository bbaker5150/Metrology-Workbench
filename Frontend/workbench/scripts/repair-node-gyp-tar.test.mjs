// @vitest-environment node
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { migrateNodeGypTarSource, repairNodeGypTar } from './repair-node-gyp-tar.mjs';

const require = createRequire(import.meta.url);
function removeFixture(root) {
  const resolved = path.resolve(root);
  const relative = path.relative(path.resolve(os.tmpdir()), resolved);
  if (path.isAbsolute(relative) || relative !== path.basename(resolved)
    || !/^node-gyp-(migration|tar8-http|tar8-file)-/.test(relative)) {
    throw new Error(`Refusing to remove an unexpected fixture path: ${resolved}`);
  }
  rmSync(resolved, { recursive: true, force: true });
}

const original = `            await pipeline(
              res.body,
              // content checksum
              new ShaSum((_, checksum) => {
                const filename = path.basename(release.tarballUrl).trim()
                contentShasums[filename] = checksum
                log.verbose('content checksum', filename, checksum)
              }),
              tar.extract({
                strip: 1,
                cwd: tarExtractDir,
                filter: isValid,
                onwarn
              })
            )`;

test('adapts only the streaming destination and preserves checksum/filter/warning code', () => {
  const source = `const before = true\n${original}\nconst after = true\n`;
  const changed = migrateNodeGypTarSource(source);
  assert.equal(changed, source.replace(`              tar.extract({
                strip: 1,
                cwd: tarExtractDir,
                filter: isValid,
                onwarn
              })`, `              async input => {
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
              }`));
  assert.equal(migrateNodeGypTarSource(changed), changed);
});

test('preserves CRLF and rejects changed or ambiguous upstream implementations', () => {
  const source = original.replaceAll('\n', '\r\n');
  const changed = migrateNodeGypTarSource(source);
  assert.equal(changed.replaceAll('\r\n', '' ).includes('\n'), false);
  assert.equal(migrateNodeGypTarSource(changed), changed);
  assert.throws(() => migrateNodeGypTarSource(original.replace('filter: isValid', 'filter: somethingElse')), /Unsupported node-gyp/);
  assert.throws(() => migrateNodeGypTarSource(original + original), /Unsupported node-gyp/);
  assert.throws(() => migrateNodeGypTarSource(changed + '\n' + original), /Unsupported node-gyp/);
});

function dependencyFixture(gypVersion = '12.4.0', tarVersion = '8.1.1') {
  const root = mkdtempSync(path.join(os.tmpdir(), 'node-gyp-migration-'));
  const gyp = path.join(root, 'node_modules/node-gyp');
  const tar = path.join(root, 'node_modules/tar');
  mkdirSync(path.join(gyp, 'lib'), { recursive: true });
  mkdirSync(tar, { recursive: true });
  writeFileSync(path.join(root, 'package.json'), '{}');
  writeFileSync(path.join(gyp, 'package.json'), JSON.stringify({ name: 'node-gyp', version: gypVersion }));
  writeFileSync(path.join(tar, 'package.json'), JSON.stringify({ name: 'tar', version: tarVersion }));
  const installPath = path.join(gyp, 'lib/install.js');
  writeFileSync(installPath, original);
  return { root, installPath };
}

test('repair updates the installed file once and fails closed for unreviewed dependencies', () => {
  for (const [gypVersion, tarVersion, accepted] of [
    ['12.4.0', '8.1.1', true],
    ['12.4.0', '7.5.24', false],
    ['12.4.0', '8.0.1', false],
    ['12.4.0', '9.0.0', false],
    ['13.1.0', '8.1.1', false],
  ]) {
    const { root, installPath } = dependencyFixture(gypVersion, tarVersion);
    try {
      if (accepted) {
        assert.equal(repairNodeGypTar(root), true);
        assert.equal(repairNodeGypTar(root), false);
        assert.match(readFileSync(installPath, 'utf8'), /input: input\.iterator\(\{ destroyOnReturn: false \}\)/);
      } else {
        assert.throws(() => repairNodeGypTar(root), /Unsupported node-gyp|Expected patched tar 8/);
        assert.equal(readFileSync(installPath, 'utf8'), original);
      }
    } finally {
      removeFixture(root);
    }
  }
});

const targetVersion = '22.99.0';
const headerName = `node-v${targetVersion}-headers.tar.gz`;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

test('tar 8 preserves app-builder-lib file archive options and prefixed extraction', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'node-gyp-tar8-file-'));
  try {
    const tar = require('tar');
    const source = path.join(root, 'application');
    const destination = path.join(root, 'extracted');
    mkdirSync(path.join(source, 'resources'), { recursive: true });
    mkdirSync(destination);
    writeFileSync(path.join(source, 'resources/app.txt'), 'packaged application');
    const archive = path.join(root, 'Workbench.tar');
    await tar.create({ file: archive, portable: true, cwd: source, prefix: 'Workbench' }, ['.']);
    await tar.extract({ file: archive, cwd: destination, strip: 1 });
    assert.equal(readFileSync(path.join(destination, 'resources/app.txt'), 'utf8'), 'packaged application');
  } finally {
    removeFixture(root);
  }
});

async function withHeadersServer(mode, check) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'node-gyp-tar8-http-'));
  let server;
  try {
    const tar = require('tar');
    assert.match(require('tar/package.json').version, /^8\./);
    const installedSource = readFileSync(require.resolve('node-gyp/lib/install.js'), 'utf8');
    assert.equal(migrateNodeGypTarSource(installedSource), installedSource, 'npm postinstall must migrate the real node-gyp before this test');
    const archiveRoot = `node-v${targetVersion}`;
    const headerDirectory = path.join(root, archiveRoot, 'include/node');
    mkdirSync(headerDirectory, { recursive: true });
    writeFileSync(path.join(headerDirectory, 'node.h'), '#define NODE_TAR8_TEST 1\n');
    writeFileSync(path.join(headerDirectory, 'config.gypi'), '{ "target_defaults": {} }\n');
    writeFileSync(path.join(headerDirectory, 'ignore.txt'), 'not a development header');
    const archivePath = path.join(root, headerName);
    const paddedTar = mode.startsWith('padded-tar');
    await tar.create({ file: archivePath, gzip: !paddedTar, cwd: root }, [archiveRoot]);
    const archive = mode === 'bad-archive' ? Buffer.from('not a tar archive')
      : paddedTar ? Buffer.concat([readFileSync(archivePath), Buffer.alloc(1024)])
        : readFileSync(archivePath);
    const library = Buffer.from('fixture node.lib');
    const requests = [];
    server = createServer((request, response) => {
      requests.push(request.url);
      if (request.url.endsWith(headerName)) {
        response.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          ...(mode === 'truncated-http' ? { 'Content-Length': archive.length } : {}),
        });
        // Multiple streamed chunks exercise the real download -> ShaSum ->
        // async tar input path. Delayed EOF also proves tar does not close
        // the input before ShaSum flushes and validates the entire download.
        void (async () => {
          const limit = mode === 'truncated-http' ? Math.ceil(archive.length / 2) : archive.length;
          for (let offset = 0; offset < limit && !response.destroyed; offset += 37) {
            response.write(archive.subarray(offset, Math.min(offset + 37, limit)));
            await new Promise(resolve => setTimeout(resolve, 1));
          }
          await new Promise(resolve => setTimeout(resolve, 15));
          if (mode === 'truncated-http') response.destroy();
          else response.end();
        })().catch(error => response.destroy(error));
      } else if (request.url.endsWith('SHASUMS256.txt')) {
        response.end(`${mode.includes('bad-checksum') ? '0'.repeat(64) : hash(archive)}  ${headerName}\n${hash(library)}  win-x64/node.lib\n`);
      } else if (request.url.endsWith('win-x64/node.lib')) {
        response.end(library);
      } else {
        response.writeHead(404).end();
      }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const gyp = require('node-gyp')();
    gyp.devDir = path.join(root, 'headers');
    gyp.opts = { 'dist-url': `http://127.0.0.1:${server.address().port}`, target: targetVersion, arch: 'x64', noproxy: '127.0.0.1' };
    await check({ gyp, requests, directory: path.join(gyp.devDir, targetVersion) });
  } finally {
    if (server) {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
    removeFixture(root);
  }
}

test('real node-gyp installs streamed local HTTP headers with tar 8 and retains file filtering', async () => {
  await withHeadersServer('valid', async ({ gyp, requests, directory }) => {
    await gyp.commands.install([targetVersion]);
    assert.equal(readFileSync(path.join(directory, 'include/node/node.h'), 'utf8'), '#define NODE_TAR8_TEST 1\n');
    assert.ok(existsSync(path.join(directory, 'include/node/config.gypi')));
    assert.equal(existsSync(path.join(directory, 'include/node/ignore.txt')), false);
    assert.equal(readFileSync(path.join(directory, 'installVersion'), 'utf8'), `${gyp.package.installVersion}\n`);
    assert.ok(requests.some(url => url.endsWith(headerName)));
    assert.ok(requests.some(url => url.endsWith('SHASUMS256.txt')));
    if (process.platform === 'win32') assert.equal(readFileSync(path.join(directory, 'x64/node.lib'), 'utf8'), 'fixture node.lib');
  });
}, 15000);

test('real node-gyp still rejects a mismatched archive checksum and rolls back', async () => {
  await withHeadersServer('bad-checksum', async ({ gyp, directory }) => {
    await assert.rejects(gyp.commands.install([targetVersion]), /local checksum .* not match remote/);
    assert.equal(existsSync(directory), false);
  });
}, 15000);

test('the complete download is hashed when tar parsing finishes before trailing zero blocks arrive', async () => {
  await withHeadersServer('padded-tar', async ({ gyp, directory }) => {
    await gyp.commands.install([targetVersion]);
    assert.equal(readFileSync(path.join(directory, 'include/node/node.h'), 'utf8'), '#define NODE_TAR8_TEST 1\n');
  });
}, 15000);

test('trailing archive padding cannot bypass the original checksum validation', async () => {
  await withHeadersServer('padded-tar-bad-checksum', async ({ gyp, directory }) => {
    await assert.rejects(gyp.commands.install([targetVersion]), /local checksum .* not match remote/);
    assert.equal(existsSync(directory), false);
  });
}, 15000);

test('tar 8 extraction failures propagate through the real download pipeline and roll back', async () => {
  await withHeadersServer('bad-archive', async ({ gyp, directory }) => {
    await assert.rejects(gyp.commands.install([targetVersion]), /archive|tarball|header/i);
    assert.equal(existsSync(directory), false);
  });
}, 15000);

test('truncated HTTP downloads reject and roll back without installing partial headers', async () => {
  await withHeadersServer('truncated-http', async ({ gyp, directory }) => {
    await assert.rejects(gyp.commands.install([targetVersion]));
    assert.equal(existsSync(directory), false);
  });
}, 15000);
