// Kleiner ZIP-Leser (Mods, Modpacks). Nur lesen, keine Abhängigkeiten.
const fs = require('fs'), zlib = require('zlib');
class Zip {
  constructor(file) {
    this.fd = fs.openSync(file, 'r');
    try {
      const size = fs.fstatSync(this.fd).size, n = Math.min(size, 65557), b = this.read(size - n, n);
      let i = b.length - 22; while (i >= 0 && b.readUInt32LE(i) !== 0x06054b50) i--;
      if (i < 0) throw new Error('Keine gültige ZIP-Datei');
      const count = b.readUInt16LE(i + 10), cs = b.readUInt32LE(i + 12), co = b.readUInt32LE(i + 16), d = this.read(co, cs);
      this.entries = new Map();
      for (let p = 0, k = 0; k < count && p + 46 <= d.length && d.readUInt32LE(p) === 0x02014b50; k++) {
        const nl = d.readUInt16LE(p + 28), name = d.toString('utf8', p + 46, p + 46 + nl);
        this.entries.set(name, { method: d.readUInt16LE(p + 10), csize: d.readUInt32LE(p + 20), size: d.readUInt32LE(p + 24), off: d.readUInt32LE(p + 42) });
        p += 46 + nl + d.readUInt16LE(p + 30) + d.readUInt16LE(p + 32);
      }
    } catch (e) { this.close(); throw e; }
  }
  read(pos, len) { const b = Buffer.alloc(len); let o = 0; while (o < len) { const r = fs.readSync(this.fd, b, o, len - o, pos + o); if (!r) break; o += r; } return b.subarray(0, o); }
  get(name, max = 256 << 20) {
    const e = this.entries.get(name); if (!e) return null;
    if (e.size > max || e.csize > max) throw new Error('Datei im Archiv ist zu groß: ' + name);
    const h = this.read(e.off, 30), start = e.off + 30 + h.readUInt16LE(26) + h.readUInt16LE(28), raw = this.read(start, e.csize);
    if (e.method === 0) return raw; if (e.method === 8) return zlib.inflateRawSync(raw, { maxOutputLength: max });
    throw new Error('Unbekannte Kompression in ' + name);
  }
  close() { if (this.fd != null) { fs.closeSync(this.fd); this.fd = null; } }
}
module.exports = { Zip };
