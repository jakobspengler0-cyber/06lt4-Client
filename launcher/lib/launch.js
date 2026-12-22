// Direktstart: lädt fehlende Spieldateien von Mojang und startet Java selbst.
const fs = require('fs'), fsp = fs.promises, path = require('path'), crypto = require('crypto'), os = require('os'); const { spawn } = require('child_process'); const { Zip } = require('./zip'); const { err } = require('./util');
const OS = { win32: 'windows', linux: 'linux', darwin: 'osx' }, vcmp = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 4; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
class Launcher {
  /** core: Core, root: gemeinsamer .minecraft-Ordner */
  constructor(core, o = {}) { this.core = core; this.platform = core.platform; this.arch = process.arch; this.release = os.release(); this.running = new Map(); Object.assign(this, o); }
  get root() { return this.core.mcDir; }
  allowed(rules) {
    if (!rules) return true; let ok = false; for (const r of rules) { if (r.features) continue; const o = r.os || {}; if (o.name && o.name !== OS[this.platform]) continue; if (o.arch && o.arch !== ({ ia32: 'x86', x64: 'x86_64' }[this.arch] || this.arch)) continue;
      if (o.version && !new RegExp(o.version).test(this.release)) continue; const v = o.versionRange; if (v && (v.min && vcmp(this.release, v.min) < 0 || v.max && vcmp(this.release, v.max) >= 0)) continue; ok = r.action === 'allow'; } return ok;
  }
  mavenPath(n) { const [a, ext = 'jar'] = n.split('@'), [g, i, v, c] = a.split(':'); return `${g.replace(/\./g, '/')}/${i}/${v}/${i}-${v}${c ? '-' + c : ''}.${ext}`; }
  within(base, rel) { const p = path.resolve(base, rel); if (!p.startsWith(path.resolve(base) + path.sep)) throw err('Ungültiger Pfad: ' + rel); return p; }
  async version(id) {
    const f = path.join(this.root, 'versions', id, id + '.json'); let j = this.core.readJson(f);
    if (!j || !j.inheritsFrom && !j.downloads) { const m = await this.core.cached('versionen', 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json', 3), v = m.versions.find(x => x.id === id); if (!v) throw err('Version ' + id + ' nicht gefunden'); await this.core.download(v.url, f, { sha1: v.sha1 }); j = this.core.readJson(f); }
    if (!j.inheritsFrom) return { ...j, jarId: j.id }; const p = await this.version(j.inheritsFrom), key = l => { const a = l.name.split('@')[0].split(':'); return [a[0], a[1], a[3] || '', l.natives ? 'n' : ''].join(':'); }, own = new Set(j.libraries.map(key));
    return { ...p, ...j, jarId: p.jarId, libraries: [...j.libraries, ...p.libraries.filter(l => !own.has(key(l)))], downloads: p.downloads, assetIndex: j.assetIndex || p.assetIndex, assets: p.assets, javaVersion: j.javaVersion || p.javaVersion, logging: j.logging || p.logging,
      arguments: p.arguments || j.arguments ? { game: [...(p.arguments?.game || []), ...(j.arguments?.game || [])], jvm: [...(p.arguments?.jvm || []), ...(j.arguments?.jvm || [])] } : undefined, minecraftArguments: j.minecraftArguments || p.minecraftArguments };
  }
  libs(v) {
    const cp = [], nat = [], get = [], base = path.join(this.root, 'libraries'); for (const l of v.libraries) {
      if (!this.allowed(l.rules)) continue; const a = l.downloads?.artifact, c = l.natives?.[OS[this.platform]]?.replace('${arch}', this.arch === 'ia32' ? '32' : '64');
      if (a || !l.downloads && !l.natives || !l.downloads && l.url) { const rel = a?.path || this.mavenPath(l.name), f = this.within(base, rel); cp.push(f); const url = a ? a.url : (l.url || 'https://libraries.minecraft.net/').replace(/^http:/, 'https:').replace(/\/?$/, '/') + rel; get.push({ f, url, sha1: a?.sha1 || l.sha1, size: a?.size }); }
      const n = c && l.downloads?.classifiers?.[c]; if (n) { const f = this.within(base, n.path); nat.push({ f, exclude: l.extract?.exclude || [] }); get.push({ f, url: n.url, sha1: n.sha1, size: n.size }); }
    } return { cp: [...new Set(cp)], nat, get };
  }
  have(x) { try { const s = fs.statSync(x.f); return s.isFile() && (x.size == null ? s.size > 0 : s.size === x.size); } catch { return false; } }
  async fetchAll(list, what) {
    const q = list.filter(x => !this.have(x)), total = q.length; if (!total) return; let n = 0, last = 0;
    const work = async () => { for (let x; (x = q.shift());) { if (!x.url) throw err('Eine Datei fehlt: ' + path.basename(x.f)); for (let t = 0; ; t++) try { await this.core.download(x.url, x.f, { sha1: x.sha1 }); break; } catch (e) { if (t >= 2) { q.length = 0; throw e; } await new Promise(r => setTimeout(r, 400 * (t + 1))); }
      n++; if (Date.now() - last > 150) { last = Date.now(); this.core.emit('progress', { what, n, total }); } } }; await Promise.all(Array.from({ length: Math.min(16, total) }, work));
  }
  async java(v) {
    const comp = v.javaVersion?.component || 'jre-legacy', plat = { win32: { x64: 'windows-x64', ia32: 'windows-x86', arm64: 'windows-arm64' }, linux: { x64: 'linux', ia32: 'linux-i386' }, darwin: { x64: 'mac-os', arm64: 'mac-os-arm64' } }[this.platform]?.[this.arch], dir = path.join(this.core.data, 'java', comp), exe = path.join(dir, 'bin', this.platform === 'win32' ? 'javaw.exe' : 'java'), mark = path.join(dir, '.fertig');
    if (fs.existsSync(mark) && fs.existsSync(exe)) return exe; if (!/^[\w-]+$/.test(comp)) throw err('Unbekannte Java-Version');
    const all = await this.core.json('https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json'), r = all[plat]?.[comp]?.[0] || (this.platform === 'win32' && all['windows-x64']?.[comp]?.[0]); if (!r) throw err('Für diese Version gibt es kein passendes Java.');
    const m = await this.core.json(r.manifest.url), get = []; for (const [k, x] of Object.entries(m.files)) if (x.type === 'file') get.push({ f: this.within(dir, k), url: x.downloads.raw.url, sha1: x.downloads.raw.sha1, size: x.downloads.raw.size, x: x.executable });
    await this.fetchAll(get, 'Java'); if (this.platform !== 'win32') for (const g of get) if (g.x) fs.chmodSync(g.f, 0o755); fs.writeFileSync(mark, r.version?.name || ''); return exe;
  }
  async assets(v) {
    const a = v.assetIndex, base = path.join(this.root, 'assets'), f = path.join(base, 'indexes', a.id + '.json'); await this.fetchAll([{ f, url: a.url, sha1: a.sha1, size: a.size }], 'Spieldaten'); const j = this.core.readJson(f), o = Object.entries(j.objects), obj = h => path.join(base, 'objects', h.slice(0, 2), h);
    for (const [, x] of o) if (!/^[0-9a-f]{40}$/.test(x.hash)) throw err('Spieldaten-Liste ist beschädigt'); const seen = new Set(); await this.fetchAll(o.filter(([, x]) => !seen.has(x.hash) && seen.add(x.hash)).map(([, x]) => ({ f: obj(x.hash), url: `https://resources.download.minecraft.net/${x.hash.slice(0, 2)}/${x.hash}`, sha1: x.hash, size: x.size })), 'Spieldaten');
    return { base, id: a.id, legacy: j.virtual || j.map_to_resources ? (dir => { for (const [k, x] of o) { const t = this.within(dir, k); if (!this.have({ f: t, size: x.size })) { fs.mkdirSync(path.dirname(t), { recursive: true }); fs.copyFileSync(obj(x.hash), t); } } return dir; }) : null, res: !!j.map_to_resources };
  }
  split(s) { return (s.match(/(?:[^\s"]+|"[^"]*")+/g) || []).map(x => x.replace(/"/g, '')); }
  stop(id) { const c = this.running.get(id); if (!c) throw err('Dieses Profil läuft gerade nicht.'); c.gestoppt = true; c.kill(); }
  /** Startet das Profil. s = { id, name, token } eines angemeldeten Kontos. */
  async start(p, vid, s, onExit) {
    if (this.running.has(p.id)) throw err('Dieses Profil läuft schon.'); if (!s?.token) throw err('Melde dich zuerst an.', 'login'); this.running.set(p.id, null);
    let done; const before = this.queue || Promise.resolve(); this.queue = new Promise(r => done = r); // Dateien nacheinander laden, spielen gleichzeitig
    try {
      await before; this.core.emit('progress', { what: 'Vorbereiten', n: 0, total: 0 }); const v = await this.version(vid), jar = path.join(this.root, 'versions', v.jarId, v.jarId + '.jar'), L = this.libs(v), c = v.downloads.client, log = v.logging?.client, lf = log && path.join(this.root, 'assets', 'log_configs', path.basename(log.file.id));
      await this.fetchAll([{ f: jar, url: c.url, sha1: c.sha1, size: c.size }, ...(log ? [{ f: lf, url: log.file.url, sha1: log.file.sha1, size: log.file.size }] : []), ...L.get], 'Minecraft'); const as = await this.assets(v), java = await this.java(v), game = this.core.game(p.id);
      const natives = path.join(this.core.data, 'natives', p.id); fs.rmSync(natives, { recursive: true, force: true }); for (const d of ['', 'java', 'jna', 'lwjgl', 'netty']) fs.mkdirSync(path.join(natives, d), { recursive: true });
      for (const n of L.nat) { const z = new Zip(n.f); try { for (const k of z.entries.keys()) if (!k.endsWith('/') && !n.exclude.some(e => k.startsWith(e))) { const t = this.within(natives, k); fs.mkdirSync(path.dirname(t), { recursive: true }); fs.writeFileSync(t, z.get(k)); } } finally { z.close(); } }
      const res = as.legacy ? as.legacy(as.res ? path.join(game, 'resources') : path.join(as.base, 'virtual', as.id)) : as.base, sep = this.platform === 'win32' ? ';' : ':';
      const vars = { auth_player_name: s.name, version_name: vid, game_directory: game, assets_root: as.base, assets_index_name: as.id, auth_uuid: s.id, auth_access_token: s.token, auth_session: `token:${s.token}:${s.id}`, clientid: '', auth_xuid: '', user_type: 'msa', version_type: v.type, user_properties: '{}', game_assets: res, natives_directory: natives, launcher_name: '06lt4-client', launcher_version: '1.3.0', classpath: [...L.cp, jar].join(sep), classpath_separator: sep, library_directory: path.join(this.root, 'libraries') };
      const fill = a => a.flatMap(x => typeof x === 'string' ? [x] : x.rules?.some(r => r.features) || !this.allowed(x.rules) ? [] : [].concat(x.value)).map(x => x.replace(/\$\{(\w+)\}/g, (m, k) => vars[k] ?? m));
      const jvm = v.arguments?.jvm?.length ? fill(v.arguments.jvm) : fill(['-Djava.library.path=${natives_directory}', '-cp', '${classpath}']), args = v.arguments?.game?.length && !v.minecraftArguments ? fill(v.arguments.game) : fill((v.minecraftArguments || '').split(' '));
      const ram = p.ram || this.core.cfg.ram, own = this.split(p.jvm || this.core.cfg.jvm || ''), extra = []; if (p.server) { if (this.core.cmp(p.mc, '1.20') >= 0 && /^\d+\./.test(p.mc)) extra.push('--quickPlayMultiplayer', p.server); else { const [h, port] = p.server.split(':'); extra.push('--server', h, '--port', port || '25565'); } }
      const full = [`-Xmx${ram}G`, ...own, ...(log ? [log.argument.replace('${path}', lf)] : []), ...jvm, v.mainClass, ...args, ...extra]; fs.mkdirSync(path.join(game, 'logs'), { recursive: true }); const lp = path.join(game, 'logs', 'start.log'), out = fs.openSync(lp, 'w'), env = { ...process.env }; for (const k of ['JAVA_TOOL_OPTIONS', '_JAVA_OPTIONS', 'JDK_JAVA_OPTIONS', 'ELECTRON_RUN_AS_NODE']) delete env[k];
      const ch = spawn(java, full, { cwd: game, detached: true, stdio: ['ignore', out, out], env }); fs.closeSync(out); await new Promise((ok, no) => { ch.once('spawn', ok); ch.once('error', e => no(err('Java ließ sich nicht starten: ' + e.message))); });
      const at = Date.now(); this.running.set(p.id, ch); ch.unref(); ch.once('exit', code => { this.running.delete(p.id); onExit?.({ code: ch.gestoppt ? 0 : code ?? 1, ms: Date.now() - at }); }); return { pid: ch.pid };
    } catch (e) { this.running.delete(p.id); throw e; } finally { done(); }
  }
}
module.exports = { Launcher };
