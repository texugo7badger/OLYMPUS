/**
 * Check every file's stored ASAR integrity before shipping an Electron build.
 * Packed data is read in bounded chunks; unpacked native files are checked too.
 * License: AGPL-3.0-or-later.
 */
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const asar = require('@electron/asar');

function assertAsarIntegrity(archive) {
  const { header, headerSize } = asar.getRawHeader(archive);
  if (!header?.files || !Number.isSafeInteger(headerSize) || headerSize < 0) {
    throw new Error('ASAR integrity: invalid archive header');
  }
  const archiveFd = fs.openSync(archive, 'r');
  const buffer = Buffer.allocUnsafe(1024 * 1024);
  const archiveSize = fs.fstatSync(archiveFd).size;
  const dataStart = 8 + headerSize;
  let maxEnd = 0;
  let packed = 0;
  let unpacked = 0;

  function hashRange(fd, start, size, name) {
    const hash = createHash('sha256');
    let remaining = size;
    let position = start;
    while (remaining > 0) {
      const count = fs.readSync(fd, buffer, 0, Math.min(buffer.length, remaining), position);
      if (count <= 0) throw new Error(`ASAR integrity: truncated file ${name}`);
      hash.update(buffer.subarray(0, count));
      remaining -= count;
      position += count;
    }
    return hash.digest('hex');
  }

  function walk(files, prefix = '') {
    for (const [name, entry] of Object.entries(files)) {
      if (!name || name === '.' || name === '..' || /[/\\]/.test(name) || !entry || typeof entry !== 'object') {
        throw new Error('ASAR integrity: invalid archive entry');
      }
      const rel = prefix ? `${prefix}/${name}` : name;
      if (entry.files) {
        walk(entry.files, rel);
        continue;
      }
      if (typeof entry.link === 'string') continue;
      const size = entry.size;
      const expected = entry.integrity;
      if (!Number.isSafeInteger(size) || size < 0 || expected?.algorithm !== 'SHA256'
        || typeof expected.hash !== 'string' || !/^[a-f0-9]{64}$/.test(expected.hash)) {
        throw new Error(`ASAR integrity: invalid metadata for ${rel}`);
      }

      let actual;
      if (entry.unpacked) {
        const file = path.join(`${archive}.unpacked`, ...rel.split('/'));
        const fd = fs.openSync(file, 'r');
        try {
          const stat = fs.fstatSync(fd);
          if (!stat.isFile() || stat.size !== size) throw new Error(`ASAR integrity: size mismatch for ${rel}`);
          actual = hashRange(fd, 0, size, rel);
        } finally {
          fs.closeSync(fd);
        }
        unpacked++;
      } else {
        if (typeof entry.offset !== 'string' || !/^\d+$/.test(entry.offset)) {
          throw new Error(`ASAR integrity: invalid offset for ${rel}`);
        }
        const offset = Number(entry.offset);
        const end = offset + size;
        if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(end) || dataStart + end > archiveSize) {
          throw new Error(`ASAR integrity: invalid archive size for ${rel}`);
        }
        maxEnd = Math.max(maxEnd, end);
        actual = hashRange(archiveFd, dataStart + offset, size, rel);
        packed++;
      }
      if (actual !== expected.hash) throw new Error(`ASAR integrity: checksum mismatch for ${rel}`);
    }
  }

  try {
    walk(header.files);
    if (dataStart + maxEnd !== archiveSize) throw new Error('ASAR integrity: archive size does not match indexed files');
    return { packed, unpacked };
  } finally {
    fs.closeSync(archiveFd);
  }
}

module.exports = { assertAsarIntegrity };
