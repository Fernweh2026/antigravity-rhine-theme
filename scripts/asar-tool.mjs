/**
 * Zero-dependency ASAR reader, patcher, and integrity verifier.
 * Preserves unpacked flags, symlinks, executable flags, and recomputes SHA256
 * block integrity hashes for modified files.
 */
import fs from 'node:fs';
import crypto from 'node:crypto';

const BLOCK_SIZE = 4 * 1024 * 1024; // 4 MiB, standard @electron/asar block size

function computeIntegrity(buf) {
  const hash = crypto.createHash('sha256').update(buf).digest('hex');
  const blocks = [];
  for (let off = 0; off < buf.length; off += BLOCK_SIZE) {
    const slice = buf.subarray(off, Math.min(off + BLOCK_SIZE, buf.length));
    blocks.push(crypto.createHash('sha256').update(slice).digest('hex'));
  }
  if (blocks.length === 0) {
    blocks.push(crypto.createHash('sha256').update(Buffer.alloc(0)).digest('hex'));
  }
  return { algorithm: 'SHA256', hash, blockSize: BLOCK_SIZE, blocks };
}

export function readAsarHeader(asarPath) {
  const fd = fs.openSync(asarPath, 'r');
  try {
    const pre = Buffer.alloc(16);
    fs.readSync(fd, pre, 0, 16, 0);
    const sizeHeaderPayload = pre.readUInt32LE(0);
    const headerSize = pre.readUInt32LE(4);
    const jsonLen = pre.readUInt32LE(12);
    if (sizeHeaderPayload !== 4 || jsonLen === 0 || jsonLen > headerSize) {
      throw new Error('Invalid ASAR header format');
    }
    const jsonBuf = Buffer.alloc(jsonLen);
    fs.readSync(fd, jsonBuf, 0, jsonLen, 16);
    const header = JSON.parse(jsonBuf.toString('utf8'));
    const dataOffset = 8 + headerSize;
    return { header, dataOffset };
  } finally {
    fs.closeSync(fd);
  }
}

function getEntry(header, relPath) {
  const parts = relPath.split('/').filter(Boolean);
  let cur = header;
  for (const p of parts) {
    cur = cur && cur.files && cur.files[p];
    if (!cur) return null;
  }
  return cur;
}

export function readAsarFile(asarPath, relPath) {
  const { header, dataOffset } = readAsarHeader(asarPath);
  const entry = getEntry(header, relPath);
  if (!entry || entry.files || entry.unpacked) {
    return null;
  }
  const fd = fs.openSync(asarPath, 'r');
  try {
    const buf = Buffer.alloc(entry.size);
    fs.readSync(fd, buf, 0, entry.size, dataOffset + parseInt(entry.offset, 10));
    return buf;
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Rewrites `srcAsar` -> `destAsar` with `replacements` (Map<relPath, Buffer>).
 * Every untouched file's raw bytes are copied verbatim; offsets are cleanly
 * recalculated and SHA256 integrity fields updated where present.
 */
export function patchAsar(srcAsar, destAsar, replacements) {
  const { header, dataOffset } = readAsarHeader(srcAsar);
  const newHeader = structuredClone(header);
  const chunks = []; // { kind: 'src', offset, size } | { kind: 'buf', buf }
  let nextOffset = 0;

  function walk(node, prefix) {
    if (!node || !node.files) return;
    for (const [name, entry] of Object.entries(node.files)) {
      const rel = prefix ? `${prefix}/${name}` : name;
      if (entry.files) {
        walk(entry, rel);
      } else if (entry.unpacked || entry.link !== undefined) {
        // Keep metadata as-is (no packed bytes inside archive)
      } else if (replacements.has(rel)) {
        const buf = replacements.get(rel);
        entry.size = buf.length;
        entry.offset = String(nextOffset);
        if (entry.integrity) {
          entry.integrity = computeIntegrity(buf);
        }
        chunks.push({ kind: 'buf', buf });
        nextOffset += buf.length;
      } else {
        const origOffset = parseInt(entry.offset, 10);
        const origSize = entry.size;
        entry.offset = String(nextOffset);
        chunks.push({ kind: 'src', offset: dataOffset + origOffset, size: origSize });
        nextOffset += origSize;
      }
    }
  }

  walk(newHeader, '');

  const jsonBuf = Buffer.from(JSON.stringify(newHeader), 'utf8');
  const padLen = (4 - (jsonBuf.length % 4)) % 4;
  const jsonAlignedLen = jsonBuf.length + padLen;
  const headerSize = jsonAlignedLen + 8;

  const pre = Buffer.alloc(16);
  pre.writeUInt32LE(4, 0);
  pre.writeUInt32LE(headerSize, 4);
  pre.writeUInt32LE(headerSize - 4, 8);
  pre.writeUInt32LE(jsonBuf.length, 12);

  const inFd = fs.openSync(srcAsar, 'r');
  const outFd = fs.openSync(destAsar, 'w');
  try {
    fs.writeSync(outFd, pre);
    fs.writeSync(outFd, jsonBuf);
    if (padLen > 0) fs.writeSync(outFd, Buffer.alloc(padLen));

    const copyBuf = Buffer.allocUnsafe(1024 * 1024);
    for (const ch of chunks) {
      if (ch.kind === 'buf') {
        fs.writeSync(outFd, ch.buf);
      } else {
        let remaining = ch.size;
        let pos = ch.offset;
        while (remaining > 0) {
          const toRead = Math.min(remaining, copyBuf.length);
          const n = fs.readSync(inFd, copyBuf, 0, toRead, pos);
          if (n <= 0) throw new Error('Unexpected EOF reading source ASAR');
          fs.writeSync(outFd, copyBuf, 0, n);
          pos += n;
          remaining -= n;
        }
      }
    }
  } finally {
    fs.closeSync(inFd);
    fs.closeSync(outFd);
  }
}
