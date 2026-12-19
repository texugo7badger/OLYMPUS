/* OLYMPUS local QR encoder — v0.1.58. Byte mode, ECC level M, versions 1-10.
 * Self-contained (no network, no dependency); used by the landing Web Connect
 * card to turn a pasted OLYMPUS pairing link into a QR code entirely in the
 * browser. Algorithm follows the QR Code specification (ISO/IEC 18004). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OLY_QR = factory();
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  var EC_BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
  var EC_CODEWORDS = [10, 16, 26, 36, 48, 64, 72, 88, 110, 130];
  var TOTAL_CODEWORDS = [26, 44, 70, 100, 134, 172, 196, 242, 292, 346];
  var ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

  var EXP = new Uint8Array(512);
  var LOG = new Uint8Array(256);
  (function () {
    var x = 1;
    for (var i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11D; }
    for (var j = 255; j < 512; j++) EXP[j] = EXP[j - 255];
  })();

  function gmul(a, b) { return (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]]; }

  function polyMul(p1, p2) {
    var out = new Uint8Array(p1.length + p2.length - 1);
    for (var i = 0; i < p1.length; i++) for (var j = 0; j < p2.length; j++) out[i + j] ^= gmul(p1[i], p2[j]);
    return out;
  }

  function ecPoly(degree) {
    var poly = new Uint8Array([1]);
    for (var i = 0; i < degree; i++) poly = polyMul(poly, new Uint8Array([1, EXP[i]]));
    return poly;
  }

  function rsEncode(data, degree) {
    var gen = ecPoly(degree);
    var padded = new Uint8Array(data.length + degree);
    padded.set(data);
    var result = padded;
    while (result.length - gen.length >= 0) {
      var coeff = result[0];
      for (var i = 0; i < gen.length; i++) result[i] ^= gmul(gen[i], coeff);
      var offset = 0;
      while (offset < result.length && result[offset] === 0) offset++;
      result = result.slice(offset);
    }
    var out = new Uint8Array(degree);
    out.set(result, degree - result.length);
    return out;
  }

  function bchDigit(value) { var d = 0; while (value !== 0) { d++; value >>>= 1; } return d; }

  function formatBits(mask) {
    var G15 = (1 << 10) | (1 << 8) | (1 << 5) | (1 << 4) | (1 << 2) | (1 << 1) | (1 << 0);
    var G15_MASK = (1 << 14) | (1 << 12) | (1 << 10) | (1 << 4) | (1 << 1);
    var data = mask; // ECC level M bits = 00
    var d = data << 10;
    var g15Bch = bchDigit(G15);
    while (bchDigit(d) - g15Bch >= 0) d ^= (G15 << (bchDigit(d) - g15Bch));
    return ((data << 10) | d) ^ G15_MASK;
  }

  function versionBits(version) {
    var G18 = (1 << 12) | (1 << 11) | (1 << 10) | (1 << 9) | (1 << 8) | (1 << 5) | (1 << 2) | (1 << 0);
    var d = version << 12;
    var g18Bch = bchDigit(G18);
    while (bchDigit(d) - g18Bch >= 0) d ^= (G18 << (bchDigit(d) - g18Bch));
    return (version << 12) | d;
  }

  function utf8(text) {
    if (typeof TextEncoder !== 'undefined') return Array.prototype.slice.call(new TextEncoder().encode(text));
    var out = [];
    for (var i = 0; i < text.length; i++) {
      var c = text.charCodeAt(i);
      if (c < 128) out.push(c);
      else if (c < 2048) out.push(192 | (c >> 6), 128 | (c & 63));
      else out.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63));
    }
    return out;
  }

  function capacity(version) {
    var dataBits = (TOTAL_CODEWORDS[version - 1] - EC_CODEWORDS[version - 1]) * 8;
    var ccBits = version < 10 ? 8 : 16;
    return Math.floor((dataBits - 4 - ccBits) / 8);
  }

  function BitBuffer() { this.buffer = []; this.length = 0; }
  BitBuffer.prototype.put = function (num, length) {
    for (var i = 0; i < length; i++) this.putBit(((num >>> (length - i - 1)) & 1) === 1);
  };
  BitBuffer.prototype.putBit = function (bit) {
    var idx = Math.floor(this.length / 8);
    if (this.buffer.length <= idx) this.buffer.push(0);
    if (bit) this.buffer[idx] |= (0x80 >>> (this.length % 8));
    this.length++;
  };

  function makeMatrix(size) {
    return { size: size, data: new Uint8Array(size * size), reserved: new Uint8Array(size * size) };
  }
  function setMod(m, r, c, value, reserved) {
    var i = r * m.size + c;
    m.data[i] = value ? 1 : 0;
    if (reserved) m.reserved[i] = 1;
  }
  function getMod(m, r, c) { return m.data[r * m.size + c]; }
  function xorMod(m, r, c, value) { m.data[r * m.size + c] ^= value ? 1 : 0; }
  function isReserved(m, r, c) { return m.reserved[r * m.size + c]; }

  function setupFinder(m) {
    var size = m.size;
    var pos = [[0, 0], [size - 7, 0], [0, size - 7]];
    for (var p = 0; p < pos.length; p++) {
      var row = pos[p][0], col = pos[p][1];
      for (var r = -1; r <= 7; r++) {
        if (row + r <= -1 || size <= row + r) continue;
        for (var c = -1; c <= 7; c++) {
          if (col + c <= -1 || size <= col + c) continue;
          var dark = (r >= 0 && r <= 6 && (c === 0 || c === 6)) ||
            (c >= 0 && c <= 6 && (r === 0 || r === 6)) ||
            (r >= 2 && r <= 4 && c >= 2 && c <= 4);
          setMod(m, row + r, col + c, dark, true);
        }
      }
    }
  }

  function setupTiming(m) {
    for (var r = 8; r < m.size - 8; r++) {
      var value = r % 2 === 0;
      setMod(m, r, 6, value, true);
      setMod(m, 6, r, value, true);
    }
  }

  function setupAlignment(m, version) {
    var coords = ALIGN[version - 1];
    var size = m.size;
    for (var i = 0; i < coords.length; i++) {
      for (var j = 0; j < coords.length; j++) {
        var row = coords[i], col = coords[j];
        if ((row === 6 && col === 6) || (row === 6 && col === size - 7) || (row === size - 7 && col === 6)) continue;
        for (var r = -2; r <= 2; r++) {
          for (var c = -2; c <= 2; c++) {
            var dark = r === -2 || r === 2 || c === -2 || c === 2 || (r === 0 && c === 0);
            setMod(m, row + r, col + c, dark, true);
          }
        }
      }
    }
  }

  function setupVersionInfo(m, version) {
    if (version < 7) return;
    var size = m.size, bits = versionBits(version);
    for (var i = 0; i < 18; i++) {
      var row = Math.floor(i / 3);
      var col = (i % 3) + size - 8 - 3;
      var mod = ((bits >> i) & 1) === 1;
      setMod(m, row, col, mod, true);
      setMod(m, col, row, mod, true);
    }
  }

  function setupFormatInfo(m, mask) {
    var size = m.size, bits = formatBits(mask);
    for (var i = 0; i < 15; i++) {
      var mod = ((bits >> i) & 1) === 1;
      if (i < 6) setMod(m, i, 8, mod, true);
      else if (i < 8) setMod(m, i + 1, 8, mod, true);
      else setMod(m, size - 15 + i, 8, mod, true);
      if (i < 8) setMod(m, 8, size - i - 1, mod, true);
      else if (i < 9) setMod(m, 8, 15 - i - 1 + 1, mod, true);
      else setMod(m, 8, 15 - i - 1, mod, true);
    }
    setMod(m, size - 8, 8, 1, true);
  }

  function setupData(m, data) {
    var size = m.size, inc = -1, row = size - 1, bitIndex = 7, byteIndex = 0;
    for (var col = size - 1; col > 0; col -= 2) {
      if (col === 6) col--;
      while (true) {
        for (var c = 0; c < 2; c++) {
          if (!isReserved(m, row, col - c)) {
            var dark = false;
            if (byteIndex < data.length) dark = ((data[byteIndex] >>> bitIndex) & 1) === 1;
            setMod(m, row, col - c, dark);
            bitIndex--;
            if (bitIndex === -1) { byteIndex++; bitIndex = 7; }
          }
        }
        row += inc;
        if (row < 0 || size <= row) { row -= inc; inc = -inc; break; }
      }
    }
  }

  function maskAt(pattern, i, j) {
    switch (pattern) {
      case 0: return (i + j) % 2 === 0;
      case 1: return i % 2 === 0;
      case 2: return j % 3 === 0;
      case 3: return (i + j) % 3 === 0;
      case 4: return (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0;
      case 5: return (i * j) % 2 + (i * j) % 3 === 0;
      case 6: return ((i * j) % 2 + (i * j) % 3) % 2 === 0;
      default: return ((i * j) % 3 + (i + j) % 2) % 2 === 0;
    }
  }

  function applyMask(pattern, m) {
    for (var col = 0; col < m.size; col++) {
      for (var row = 0; row < m.size; row++) {
        if (isReserved(m, row, col)) continue;
        xorMod(m, row, col, maskAt(pattern, row, col));
      }
    }
  }

  function penalty(m) {
    var size = m.size, points = 0, row, col;
    for (row = 0; row < size; row++) {
      var sameCol = 0, sameRow = 0, lastCol = null, lastRow = null;
      for (col = 0; col < size; col++) {
        var a = getMod(m, row, col);
        if (a === lastCol) sameCol++; else { if (sameCol >= 5) points += 3 + (sameCol - 5); lastCol = a; sameCol = 1; }
        var b = getMod(m, col, row);
        if (b === lastRow) sameRow++; else { if (sameRow >= 5) points += 3 + (sameRow - 5); lastRow = b; sameRow = 1; }
      }
      if (sameCol >= 5) points += 3 + (sameCol - 5);
      if (sameRow >= 5) points += 3 + (sameRow - 5);
    }
    for (row = 0; row < size - 1; row++) {
      for (col = 0; col < size - 1; col++) {
        var sum = getMod(m, row, col) + getMod(m, row, col + 1) + getMod(m, row + 1, col) + getMod(m, row + 1, col + 1);
        if (sum === 4 || sum === 0) points += 3;
      }
    }
    for (row = 0; row < size; row++) {
      var bitsCol = 0, bitsRow = 0;
      for (col = 0; col < size; col++) {
        bitsCol = ((bitsCol << 1) & 0x7FF) | getMod(m, row, col);
        if (col >= 10 && (bitsCol === 0x5D0 || bitsCol === 0x05D)) points += 40;
        bitsRow = ((bitsRow << 1) & 0x7FF) | getMod(m, col, row);
        if (col >= 10 && (bitsRow === 0x5D0 || bitsRow === 0x05D)) points += 40;
      }
    }
    var darkCount = 0;
    for (var i = 0; i < m.data.length; i++) darkCount += m.data[i];
    var k = Math.abs(Math.ceil((darkCount * 100 / m.data.length) / 5) - 10);
    return points + k * 10;
  }

  function encode(text) {
    if (typeof text !== 'string' || !text.length) throw new Error('QR text is required');
    var bytes = utf8(text);
    var version = 0;
    for (var v = 1; v <= 10; v++) {
      if (bytes.length <= capacity(v)) { version = v; break; }
    }
    if (!version) throw new Error('QR data too long (max 213 bytes at ECC M)');
    var totalCodewords = TOTAL_CODEWORDS[version - 1];
    var ecTotal = EC_CODEWORDS[version - 1];
    var dataTotal = totalCodewords - ecTotal;
    var dataBits = dataTotal * 8;
    var ccBits = version < 10 ? 8 : 16;

    var buffer = new BitBuffer();
    buffer.put(4, 4);
    buffer.put(bytes.length, ccBits);
    for (var i = 0; i < bytes.length; i++) buffer.put(bytes[i], 8);
    if (buffer.length + 4 <= dataBits) buffer.put(0, 4);
    while (buffer.length % 8 !== 0) buffer.putBit(0);
    var remaining = (dataBits - buffer.length) / 8;
    for (var p = 0; p < remaining; p++) buffer.put(p % 2 ? 0x11 : 0xEC, 8);

    // Blocks + Reed-Solomon
    var blocks = EC_BLOCKS[version - 1];
    var blocksInGroup2 = totalCodewords % blocks;
    var blocksInGroup1 = blocks - blocksInGroup2;
    var totalInGroup1 = Math.floor(totalCodewords / blocks);
    var dataInGroup1 = Math.floor(dataTotal / blocks);
    var dataInGroup2 = dataInGroup1 + 1;
    var ecCount = totalInGroup1 - dataInGroup1;
    var dc = [], ec = [], offset = 0, maxData = 0;
    for (var b = 0; b < blocks; b++) {
      var size = b < blocksInGroup1 ? dataInGroup1 : dataInGroup2;
      dc[b] = new Uint8Array(buffer.buffer.slice(offset, offset + size));
      ec[b] = rsEncode(dc[b], ecCount);
      offset += size;
      if (size > maxData) maxData = size;
    }
    var codewords = new Uint8Array(totalCodewords);
    var idx = 0, r2, i2;
    for (i2 = 0; i2 < maxData; i2++) for (r2 = 0; r2 < blocks; r2++) if (i2 < dc[r2].length) codewords[idx++] = dc[r2][i2];
    for (i2 = 0; i2 < ecCount; i2++) for (r2 = 0; r2 < blocks; r2++) codewords[idx++] = ec[r2][i2];

    var moduleCount = version * 4 + 17;
    var m = makeMatrix(moduleCount);
    setupFinder(m);
    setupTiming(m);
    setupAlignment(m, version);
    setupFormatInfo(m, 0);
    setupVersionInfo(m, version);
    setupData(m, codewords);
    var best = 0, bestPenalty = Infinity;
    for (var mask = 0; mask < 8; mask++) {
      setupFormatInfo(m, mask);
      applyMask(mask, m);
      var score = penalty(m);
      applyMask(mask, m);
      if (score < bestPenalty) { bestPenalty = score; best = mask; }
    }
    applyMask(best, m);
    setupFormatInfo(m, best);
    return { version: version, size: moduleCount, mask: best, modules: m.data };
  }

  function renderToCanvas(canvas, text, opts) {
    opts = opts || {};
    var qr = encode(text);
    var margin = opts.margin == null ? 4 : opts.margin;
    var target = opts.size || 320;
    var total = qr.size + margin * 2;
    var scale = Math.max(2, Math.floor(target / total));
    var dim = total * scale;
    canvas.width = dim;
    canvas.height = dim;
    var ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas 2d unavailable');
    ctx.fillStyle = opts.light || '#FFFFFF';
    ctx.fillRect(0, 0, dim, dim);
    ctx.fillStyle = opts.dark || '#080B12';
    for (var row = 0; row < qr.size; row++) {
      for (var col = 0; col < qr.size; col++) {
        if (qr.modules[row * qr.size + col]) ctx.fillRect((col + margin) * scale, (row + margin) * scale, scale, scale);
      }
    }
    return qr;
  }

  function toDataURL(text, opts) {
    if (typeof document === 'undefined') throw new Error('canvas unavailable');
    var canvas = document.createElement('canvas');
    renderToCanvas(canvas, text, opts || {});
    return canvas.toDataURL('image/png');
  }

  return { encode: encode, renderToCanvas: renderToCanvas, toDataURL: toDataURL, capacity: capacity };
});
