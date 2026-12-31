/**
 * Reads the VBA source out of an Excel workbook (.xlsm) or an exported module
 * (.bas/.frm/.cls), and splits it into procedures. Nothing is executed and the
 * workbook is never written to. Node standard library only, so the audit tools
 * run on any machine that can build the app.
 *
 * Formats: ZIP (xlsm) > OLE compound file (vbaProject.bin, [MS-CFB]) >
 * compressed module streams ([MS-OVBA] 2.4.1).
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { inflateRawSync } from 'node:zlib';

export const sha256 = (data) => createHash('sha256').update(data).digest('hex');

function readZipEntry(zip, wanted) {
  let end = zip.length - 22;
  while (end >= 0 && zip.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error('Not a ZIP-based Excel workbook.');
  let at = zip.readUInt32LE(end + 16);
  for (let n = zip.readUInt16LE(end + 10); n > 0; n--) {
    const nameLength = zip.readUInt16LE(at + 28);
    const name = zip.toString('utf8', at + 46, at + 46 + nameLength);
    if (name === wanted) {
      const local = zip.readUInt32LE(at + 42);
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const data = zip.subarray(start, start + zip.readUInt32LE(at + 20));
      return zip.readUInt16LE(at + 10) === 0 ? data : inflateRawSync(data);
    }
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  return null;
}

/** Minimal [MS-CFB] reader: returns { 'VBA/ModuleName': Buffer, ... }. */
function readCompoundFile(file) {
  if (file.readUInt32BE(0) !== 0xd0cf11e0) throw new Error('vbaProject.bin is not an OLE compound file.');
  const sectorSize = 1 << file.readUInt16LE(30);
  const miniSize = 1 << file.readUInt16LE(32);
  const miniCutoff = file.readUInt32LE(56);
  const sector = (id) => file.subarray((id + 1) * sectorSize, (id + 2) * sectorSize);
  const END = 0xfffffffa;

  const fatSectors = [];
  for (let i = 0; i < 109; i++) fatSectors.push(file.readUInt32LE(76 + i * 4));
  for (let next = file.readUInt32LE(68); next < END;) {
    const block = sector(next);
    for (let i = 0; i < sectorSize / 4 - 1; i++) fatSectors.push(block.readUInt32LE(i * 4));
    next = block.readUInt32LE(sectorSize - 4);
  }
  const fat = [];
  for (const id of fatSectors.filter((value) => value < END)) {
    const block = sector(id);
    for (let i = 0; i < sectorSize; i += 4) fat.push(block.readUInt32LE(i));
  }
  const chain = (start, table, read) => {
    const parts = [];
    for (let id = start; id < END; id = table[id]) {
      if (parts.length > table.length) throw new Error('Corrupt sector chain.');
      parts.push(read(id));
    }
    return Buffer.concat(parts);
  };

  const directory = chain(file.readUInt32LE(48), fat, sector);
  const entries = [];
  for (let at = 0; at + 128 <= directory.length; at += 128) {
    const length = directory.readUInt16LE(at + 64);
    entries.push({
      name: length > 2 ? directory.toString('utf16le', at, at + length - 2) : '',
      type: directory[at + 66], left: directory.readUInt32LE(at + 68),
      right: directory.readUInt32LE(at + 72), child: directory.readUInt32LE(at + 76),
      start: directory.readUInt32LE(at + 116), size: directory.readUInt32LE(at + 120),
    });
  }
  const mini = chain(entries[0].start, fat, sector);
  const miniFatBytes = chain(file.readUInt32LE(60), fat, sector);
  const miniFat = [];
  for (let i = 0; i < miniFatBytes.length; i += 4) miniFat.push(miniFatBytes.readUInt32LE(i));
  const miniSector = (id) => mini.subarray(id * miniSize, (id + 1) * miniSize);

  const streams = {};
  const walk = (id, path) => {
    if (id >= END || !entries[id]) return;
    const entry = entries[id];
    walk(entry.left, path);
    walk(entry.right, path);
    if (entry.type === 1) walk(entry.child, `${path}${entry.name}/`);
    if (entry.type === 2) {
      const data = entry.size < miniCutoff
        ? chain(entry.start, miniFat, miniSector) : chain(entry.start, fat, sector);
      streams[path + entry.name] = data.subarray(0, entry.size);
    }
  };
  walk(entries[0].child, '');
  return streams;
}

/** [MS-OVBA] 2.4.1.3 decompression. */
function decompress(data) {
  if (data[0] !== 1) throw new Error('Unexpected VBA container signature.');
  const out = [];
  let at = 1;
  while (at + 1 < data.length) {
    const header = data.readUInt16LE(at);
    const end = Math.min(data.length, at + (header & 0xfff) + 3);
    const chunkStart = out.length;
    at += 2;
    if (!(header & 0x8000)) {
      while (at < end) out.push(data[at++]);
      continue;
    }
    while (at < end) {
      const flags = data[at++];
      for (let bit = 0; bit < 8 && at < end; bit++) {
        if (!((flags >> bit) & 1)) { out.push(data[at++]); continue; }
        const token = data.readUInt16LE(at);
        at += 2;
        const position = out.length - chunkStart;
        let bits = 4;
        while ((1 << bits) < position) bits++;
        const length = (token & (0xffff >> bits)) + 3;
        const offset = (token >> (16 - bits)) + 1;
        for (let i = 0; i < length; i++) out.push(out[out.length - offset]);
      }
    }
  }
  return Buffer.from(out);
}

/** Module name -> { offset }, from the decompressed VBA/dir stream ([MS-OVBA] 2.3.4.2). */
function moduleOffsets(dir) {
  const modules = [];
  let current = null;
  for (let at = 0; at + 6 <= dir.length;) {
    const id = dir.readUInt16LE(at);
    let size = dir.readUInt32LE(at + 2);
    if (id === 0x0009) size = 6; // PROJECTVERSION understates its own size.
    const value = dir.subarray(at + 6, at + 6 + size);
    if (id === 0x0019) modules.push(current = { name: value.toString('latin1'), stream: '', offset: 0 });
    else if (id === 0x001a && current) current.stream = value.toString('latin1');
    else if (id === 0x0031 && current) current.offset = value.readUInt32LE(0);
    at += 6 + size;
  }
  return modules;
}

/** Load every module as { name: source }. Accepts a workbook or exported module files. */
export function loadVba(path) {
  const bytes = readFileSync(path);
  if (/^\.(bas|frm|cls)$/i.test(extname(path))) {
    return { sha256: sha256(bytes), modules: { [basename(path, extname(path))]: normalize(bytes.toString('latin1')) } };
  }
  const project = readZipEntry(bytes, 'xl/vbaProject.bin');
  if (!project) throw new Error('This workbook has no VBA project.');
  const streams = readCompoundFile(project);
  const modules = {};
  for (const { name, stream, offset } of moduleOffsets(decompress(streams['VBA/dir']))) {
    const source = streams[`VBA/${stream || name}`];
    if (source) modules[name] = normalize(new TextDecoder('windows-1252').decode(decompress(source.subarray(offset))));
  }
  return { sha256: sha256(bytes), modules };
}

const normalize = (text) => text.replace(/\r\n?/g, '\n');

const PROCEDURE = /^[ \t]*(?:(?:Public|Private|Friend)[ \t]+)?(?:Static[ \t]+)?(?:Function|Sub|Property[ \t]+(?:Get|Let|Set))[ \t]+(\w+)/i;
const PROCEDURE_END = /^[ \t]*End[ \t]+(?:Function|Sub|Property)\b/i;

/** Split a module into its declarations and its procedures, keeping the text verbatim. */
export function splitProcedures(source) {
  const declarations = [];
  const procedures = {};
  let name = null;
  let buffer = [];
  source.split('\n').forEach((line, index) => {
    if (!name) {
      const match = PROCEDURE.exec(line);
      if (!match) { declarations.push(line); return; }
      name = match[1];
      buffer = [];
      procedures[name] = { name, line: index + 1 };
    }
    buffer.push(line);
    if (PROCEDURE_END.test(line)) {
      procedures[name].text = buffer.join('\n');
      name = null;
    }
  });
  return { declarations: declarations.join('\n'), procedures };
}

/** Remove a trailing comment, respecting quoted strings. */
export function stripComment(line) {
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"') quoted = !quoted;
    else if (line[i] === "'" && !quoted) return line.slice(0, i);
  }
  return line;
}

/** Fingerprint of what a procedure does: comments, spacing, line breaks and letter case are ignored. */
export function procedureFingerprint(text) {
  const code = text.split('\n').map(stripComment).join('\n').replace(/[ \t]_[ \t]*\n/g, ' ');
  let out = '';
  // Text inside quotes is kept exactly; outside, spacing collapses.
  for (const [i, part] of code.split('"').entries()) {
    out += i % 2 ? `"${part}"` : part.toLowerCase().replace(/[ \t]+/g, ' ').replace(/ ?([(),=<>+\-*/^&:]) ?/g, '$1').replace(/\s*\n\s*/g, '\n');
  }
  return sha256(out.trim()).slice(0, 16);
}

/** Every procedure of every module, as { 'module.Procedure': { module, name, line, text, fingerprint } }. */
export function listProcedures(modules) {
  const all = {};
  for (const [module, source] of Object.entries(modules)) {
    const { declarations, procedures } = splitProcedures(source);
    // Module-level constants, types and variables. They matter as much as the code.
    const text = declarations.split('\n').filter((line) => line.trim() && !/^\s*(Attribute VB_|')/i.test(line)).join('\n');
    if (text) all[`${module}.Declarations`] = { module, name: 'Declarations', line: 1, text, fingerprint: procedureFingerprint(text) };
    for (const procedure of Object.values(procedures)) {
      all[`${module}.${procedure.name}`] = { module, ...procedure, fingerprint: procedureFingerprint(procedure.text) };
    }
  }
  return all;
}
