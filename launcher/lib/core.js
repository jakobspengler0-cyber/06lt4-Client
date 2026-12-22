const fs = require('fs'), fsp = fs.promises, path = require('path'), crypto = require('crypto'), os = require('os');
const { spawn, execFile } = require('child_process');
const { Zip } = require('./zip'), { GUID } = require('./auth');

const UA = '06lt4-Client/1.3.0 (Minecraft-Launcher)';
const TYPES = { mod: { dir: 'mods', ext: ['.jar'] }, resourcepack: { dir: 'resourcepacks', ext: ['.zip'] }, shader: { dir: 'shaderpacks', ext: ['.zip'] } };
const CF_CLASS = { mod: 6, resourcepack: 12, shader: 6552, modpack: 4471 }, CF_LOADER = { forge: 1, fabric: 4, quilt: 5, neoforge: 6 };
const PACK_HOSTS = ['cdn.modrinth.com', 'github.com', 'raw.githubusercontent.com', 'gitlab.com'];
const PERF = ['fabric-api', 'sodium', 'lithium', 'ferrite-core', 'immediatelyfast', 'entityculling', 'modernfix'];

const num = v => (v.match(/^\d+(\.\d+)*/) || ['0'])[0].split('.').map(Number);
const cmp = (a, b) => { const x = num(a), y = num(b); for (let i = 0; i < 4; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
const safeName = n => { const b = path.basename(String(n).replace(/\\/g, '/')).replace(/[<>:"|?*\x00-\x1f]/g, '_'); if (!b || b === '.' || b === '..') throw new Error('Ungültiger Dateiname'); return b; };
const inside = (root, rel) => { const p = path.resolve(root, rel); if (p !== root && !p.startsWith(root + path.sep)) throw new Error('Ungültiger Pfad im Paket: ' + rel); return p; };
const { err } = require('./util');

class Core {
  /** o: { data, mcDir, modJar, icon, fetch, emit, secret:{get,set}, platform, env } */
  constructor(o) {
    Object.assign(this, { emit: () => {}, platform: process.platform, env: process.env }, o);
    this.inst = path.join(this.data, 'profile'); fs.mkdirSync(this.inst, { recursive: true });
    this.cfgFile = path.join(this.data, 'einstellungen.json'); this.cfg = Object.assign({ ram: 4, jvm: '', last: null, clientId: '', accent: 'lila', direct: true }, this.readJson(this.cfgFile));
    if (this.cfg.mcDir) this.mcDir = this.cfg.mcDir;
  }
  get cmp() { return cmp; }
  readJson(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } }
  writeJson(f, v) { const t = f + '.tmp'; fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(t, JSON.stringify(v, null, 2)); fs.renameSync(t, f); }

  // ---- Netz ----
  async req(url, opt = {}) {
    if (!/^https:\/\//.test(url)) throw err('Unsichere Adresse abgelehnt');
    let r; try { r = await this.fetch(url, { ...opt, headers: { 'User-Agent': UA, ...(opt.headers || {}) }, signal: AbortSignal.timeout(opt.timeout || 30000) }); }
    catch { throw err('Keine Verbindung zu ' + new URL(url).hostname + '. Bist du online?', 'net'); }
    if (!r.ok) throw Object.assign(err(new URL(url).hostname + ' meldet Fehler ' + r.status, 'http'), { status: r.status });
    return r;
  }
  async json(url, opt) { return (await this.req(url, opt)).json(); }
  /** Mit Zwischenspeicher, damit Listen auch offline da sind. */
  async cached(name, url, hours) {
    const f = path.join(this.data, 'cache', name + '.json'), c = this.readJson(f);
    if (c && Date.now() - c.at < hours * 36e5) return c.v;
    try { const v = await this.json(url); this.writeJson(f, { at: Date.now(), v }); return v; } catch (e) { if (c) return c.v; throw e; }
  }
  async download(url, dest, hashes = {}, headers) {
    const r = await this.req(url, { timeout: 300000, headers }), buf = Buffer.from(await r.arrayBuffer());
    for (const a of ['sha512', 'sha1']) if (hashes[a]) { if (crypto.createHash(a).update(buf).digest('hex') !== hashes[a].toLowerCase()) throw err('Prüfsumme stimmt nicht: ' + path.basename(dest)); break; }
    await fsp.mkdir(path.dirname(dest), { recursive: true }); const tmp = `${dest}.${crypto.randomBytes(4).toString('hex')}.teil`; await fsp.writeFile(tmp, buf); await fsp.rename(tmp, dest);
  }

  // ---- Versionen ----
  async versions() { const m = await this.cached('versionen', 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json', 3); return { latest: m.latest, list: m.versions.map(v => ({ id: v.id, type: v.type })) }; }
  /** Welche Mod-Loader gibt es für diese Version? */
  async loaders(mc) {
    const q = encodeURIComponent(mc), ask = async f => { try { return await f(); } catch (e) { if (e.code === 'http' && e.status >= 400 && e.status < 500) return null; throw e; } };
    const [fabric, quilt, forge, neoforge] = await Promise.all([
      ask(async () => { const l = await this.json(`https://meta.fabricmc.net/v2/versions/loader/${q}`); return (l.find(x => x.loader.stable) || l[0])?.loader.version; }),
      ask(async () => { const l = await this.json(`https://meta.quiltmc.org/v3/versions/loader/${q}`); return (l.find(x => !/beta|pre|alpha/.test(x.loader.version)) || l[0])?.loader.version; }),
      ask(async () => { const p = (await this.cached('forge', 'https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json', 6)).promos; return p[mc + '-recommended'] || p[mc + '-latest']; }),
      ask(async () => { const all = (await this.cached('neoforge', 'https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge', 6)).versions, pre = this.neoPrefix(mc); const l = all.filter(v => v.startsWith(pre)); return l.filter(v => !/beta|alpha/.test(v)).pop() || l.pop(); })
    ].map(p => p.catch(() => undefined)));
    return { fabric: fabric || null, quilt: quilt || null, forge: forge || null, neoforge: neoforge || null };
  }
  neoPrefix(mc) { const n = num(mc); return n[0] === 1 ? `${n[1]}.${n[2] || 0}.` : `${n[0]}.${n[1] || 0}.${n[2] || 0}.`; }
  /** Das Rechts-Shift-Menü läuft mit Fabric/Quilt von 1.14 bis 26.2 (ab 26.3 andere Fenstertechnik). */
  menuOk(mc, loader) { return (loader === 'fabric' || loader === 'quilt') && /^\d+\.\d+(\.\d+)?$/.test(mc) && cmp(mc, '1.14') >= 0 && cmp(mc, '26.3') < 0; }

  // ---- Profile ----
  dir(id) { if (!/^[a-z0-9-]{1,60}$/.test(id)) throw err('Unbekanntes Profil'); return path.join(this.inst, id); }
  game(id) { return path.join(this.dir(id), 'spiel'); }
  load(id) { const v = this.readJson(path.join(this.dir(id), 'profil.json')); if (!v) throw err('Profil nicht gefunden'); return { content: {}, ...v, id }; }
  save(p) { this.writeJson(path.join(this.dir(p.id), 'profil.json'), p); }
  list() {
    return fs.readdirSync(this.inst).map(id => { try { const p = this.load(id); return { ...p, menu: this.menuOk(p.mc, p.loader), mods: this.count(p.id) }; } catch { return null; } }).filter(Boolean)
      .sort((a, b) => (b.played || b.created) - (a.played || a.created));
  }
  count(id) { try { return fs.readdirSync(path.join(this.game(id), 'mods')).filter(f => f.endsWith('.jar')).length; } catch { return 0; } }
  async create({ name, mc, loader = 'vanilla' }) {
    name = String(name || '').trim().slice(0, 40) || `${mc} ${loader === 'vanilla' ? '' : loader}`.trim();
    if (!/^[\w.\- ]{1,40}$/.test(mc)) throw err('Ungültige Version');
    let lv = null; if (loader !== 'vanilla') { lv = (await this.loaders(mc))[loader]; if (!lv) throw err(`Für ${mc} gibt es kein ${loader}.`); }
    const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'profil';
    let id = base, n = 2; while (fs.existsSync(this.dir(id))) id = base + '-' + n++;
    const p = { id, name, mc, loader, loaderVersion: lv, ram: null, jvm: '', created: Date.now(), content: {} };
    for (const t of Object.values(TYPES)) fs.mkdirSync(path.join(this.game(id), t.dir), { recursive: true });
    this.save(p); this.addMenu(p, true); this.cfg.last = id; this.saveCfg(); return p;
  }
  addMenu(p, force) {
    if (!this.menuOk(p.mc, p.loader)) return false;
    const f = path.join(this.game(p.id), 'mods', '06lt4-client.jar'), has = fs.existsSync(f);
    if (!force && !has) return false; // bewusst entfernt oder ausgeschaltet
    const src = fs.readFileSync(this.modJar); if (!has || !src.equals(fs.readFileSync(f))) fs.writeFileSync(f, src);
    // Ab 26.x kann Minecraft Vulkan nutzen. Das Menü braucht OpenGL.
    if (cmp(p.mc, '26.0') >= 0) { const o = path.join(this.game(p.id), 'options.txt'), t = fs.existsSync(o) ? fs.readFileSync(o, 'utf8') : ''; if (!/^preferredGraphicsBackend:/m.test(t)) fs.writeFileSync(o, t + (t && !t.endsWith('\n') ? '\n' : '') + 'preferredGraphicsBackend:"opengl"\n'); }
    return true;
  }
  update(id, ch) {
    const p = this.load(id); if (ch.name != null) p.name = String(ch.name).trim().slice(0, 40) || p.name;
    if ('ram' in ch) p.ram = ch.ram == null ? null : Math.max(1, Math.min(64, Math.round(ch.ram))); if (ch.jvm != null) p.jvm = this.cleanJvm(ch.jvm);
    if ('acc' in ch) p.acc = /^[\w-]{1,40}$/.test(ch.acc || '') ? ch.acc : null;
    if (ch.server != null) { const v = String(ch.server).trim(); if (v && !/^[a-z0-9.-]{1,253}(:\d{1,5})?$/i.test(v)) throw err('Das ist keine gültige Serveradresse.'); p.server = v; } this.save(p); return p;
  }
  cleanJvm(s) { return String(s).replace(/[\r\n]+/g, ' ').trim().slice(0, 1000); }
  async changeVersion(id, { mc, loader }) {
    const p = this.load(id); let lv = null; if (loader !== 'vanilla') { lv = (await this.loaders(mc))[loader]; if (!lv) throw err(`Für ${mc} gibt es kein ${loader}.`); }
    const jar = path.join(this.game(id), 'mods', '06lt4-client.jar'), had = fs.existsSync(jar), before = this.menuOk(p.mc, p.loader);
    p.mc = mc; p.loader = loader; p.loaderVersion = lv; this.save(p);
    if (!this.menuOk(mc, loader)) fs.rmSync(jar, { force: true }); else if (had || !before) this.addMenu(p, true); return p;
  }
  saveCfg() { this.writeJson(this.cfgFile, this.cfg); }
  setCfg(c) { if (c.ram != null) this.cfg.ram = Math.max(1, Math.min(64, Math.round(c.ram))); if (c.jvm != null) this.cfg.jvm = this.cleanJvm(c.jvm); if (c.last !== undefined) this.cfg.last = c.last; if (c.mcDir) { this.cfg.mcDir = this.mcDir = c.mcDir; } if (['lila', 'blau', 'pink', 'gruen', 'rot'].includes(c.accent)) this.cfg.accent = c.accent; if (c.direct != null) this.cfg.direct = !!c.direct; if (c.clientId != null) { const v = String(c.clientId).trim(); if (v && !GUID.test(v)) throw err('Eine App-ID sieht so aus: 12345678-1234-1234-1234-123456789abc'); this.cfg.clientId = v; } this.saveCfg(); }

  // ---- Inhalte ----
  content(id, type) {
    const p = this.load(id), d = path.join(this.game(id), TYPES[type].dir); let files = []; try { files = fs.readdirSync(d, { withFileTypes: true }); } catch { }
    return files.filter(f => { const n = f.name.replace(/\.disabled$/, ''); return TYPES[type].ext.some(e => n.toLowerCase().endsWith(e)) || type !== 'mod' && f.isDirectory(); }).map(f => {
      const clean = f.name.replace(/\.disabled$/, ''), m = p.content[type + '/' + clean] || {}, own = clean === '06lt4-client.jar';
      return { file: f.name, on: !f.name.endsWith('.disabled'), title: own ? '06lt4 Menü (rechte Umschalttaste)' : m.title || this.jarName(path.join(d, f.name), type) || clean, version: m.version || '', icon: m.icon || '', source: m.source || '', project: m.project || '', own };
    }).sort((a, b) => b.own - a.own || a.title.localeCompare(b.title, 'de'));
  }
  jarName(f, type) {
    if (type !== 'mod') return null; const st = fs.statSync(f), k = f + st.size + st.mtimeMs; this.names ??= new Map(); if (this.names.has(k)) return this.names.get(k);
    let n = null, z; try { z = new Zip(f); const j = z.get('fabric.mod.json', 1 << 20); if (j) n = JSON.parse(j.toString('utf8').replace(/[\x00-\x1f]+/g, ' ')).name;
      if (!n) { const t = z.get('META-INF/neoforge.mods.toml', 1 << 20) || z.get('META-INF/mods.toml', 1 << 20); n = t && (t.toString('utf8').match(/displayName\s*=\s*["']([^"']+)/) || [])[1]; } } catch { } finally { z?.close(); }
    n = typeof n === 'string' ? n.slice(0, 80) : null; this.names.set(k, n); return n;
  }
  file(id, type, f) { return path.join(this.game(id), TYPES[type].dir, safeName(f)); }
  toggle(id, type, f) { const a = this.file(id, type, f), b = f.endsWith('.disabled') ? a.slice(0, -9) : a + '.disabled'; if (fs.existsSync(b)) fs.rmSync(b); this.rename(a, b); }
  rename(a, b) { try { fs.renameSync(a, b); } catch (e) { throw err(/EBUSY|EPERM|EACCES/.test(e.code) ? 'Die Datei wird gerade benutzt. Schließ Minecraft und versuch es noch einmal.' : e.message); } }
  addFiles(id, files) {
    let n = 0; const p = this.load(id); for (const f of files) {
      const e = path.extname(f).toLowerCase(); let type = e === '.jar' ? 'mod' : null;
      if (e === '.zip') { let z; try { z = new Zip(f); type = [...z.entries.keys()].some(k => /^([^/]+\/)?shaders\//.test(k)) ? 'shader' : z.entries.has('pack.mcmeta') ? 'resourcepack' : null; } catch { } finally { z?.close(); } }
      if (type) { fs.copyFileSync(f, this.file(p.id, type, path.basename(f))); n++; }
    } return n;
  }

  // ---- Suche ----
  async search({ source, type, query, mc, loader, offset = 0 }) {
    const q = String(query || '').slice(0, 100);
    if (source === 'curseforge') {
      const u = new URLSearchParams({ gameId: 432, classId: CF_CLASS[type], searchFilter: q, sortField: q ? 1 : 2, sortOrder: 'desc', index: offset, pageSize: 20 }); if (mc) u.set('gameVersion', mc); if (type === 'mod' && mc && CF_LOADER[loader]) u.set('modLoaderType', CF_LOADER[loader]);
      const r = await this.cf('/mods/search?' + u); return { total: Math.min(10000, r.pagination.totalCount), hits: r.data.map(m => ({ id: String(m.id), title: m.name, desc: m.summary, icon: m.logo?.thumbnailUrl || '', author: m.authors?.[0]?.name || '', downloads: m.downloadCount, url: m.links?.websiteUrl || '' })) };
    }
    const fac = [[`project_type:${type}`]]; if (mc) fac.push([`versions:${mc}`]); if (type === 'mod' && loader && loader !== 'vanilla') fac.push(loader === 'quilt' ? ['categories:quilt', 'categories:fabric'] : [`categories:${loader}`]);
    const r = await this.json('https://api.modrinth.com/v2/search?' + new URLSearchParams({ query: q, facets: JSON.stringify(fac), index: q ? 'relevance' : 'downloads', offset, limit: 20 }));
    return { total: r.total_hits, hits: r.hits.map(h => ({ id: h.project_id, title: h.title, desc: h.description, icon: h.icon_url || '', author: h.author, downloads: h.downloads, url: `https://modrinth.com/${type}/${h.slug}` })) };
  }
  cfKey() { const k = this.secret.get(); if (!k) throw err('Für CurseForge fehlt noch dein API-Schlüssel.', 'cfkey'); return k; }
  async cf(p) { try { return await this.json('https://api.curseforge.com/v1' + p, { headers: { 'x-api-key': this.cfKey(), Accept: 'application/json' } }); } catch (e) { if (e.status === 403 || e.status === 401) throw err('CurseForge lehnt deinen API-Schlüssel ab. Prüf ihn in den Einstellungen.', 'cfkey'); throw e; } }

  // ---- Installieren ----
  mrLoaders(l) { return l === 'quilt' ? ['quilt', 'fabric'] : [l]; }
  /** Sucht die passende Datei. */
  async pick(source, type, project, p) {
    if (source === 'curseforge') {
      const u = new URLSearchParams({ gameVersion: p.mc, pageSize: 50 }), tries = type === 'mod' ? (p.loader === 'quilt' ? [5, 4] : [CF_LOADER[p.loader]]) : [null];
      for (const l of tries) { if (l) u.set('modLoaderType', l); const f = (await this.cf(`/mods/${encodeURIComponent(project)}/files?` + u)).data.sort((a, b) => a.releaseType - b.releaseType || new Date(b.fileDate) - new Date(a.fileDate))[0];
        if (f) return { file: f.fileName, url: f.downloadUrl, hashes: { sha1: f.hashes?.find(h => h.algo === 1)?.value }, version: f.displayName, deps: (f.dependencies || []).filter(d => d.relationType === 3).map(d => ({ project: String(d.modId) })), headers: { 'x-api-key': this.cfKey() } }; }
      return null;
    }
    const u = new URLSearchParams({ game_versions: JSON.stringify([p.mc]) }); if (type === 'mod') u.set('loaders', JSON.stringify(this.mrLoaders(p.loader)));
    const l = await this.json(`https://api.modrinth.com/v2/project/${encodeURIComponent(project)}/version?` + u), rank = { release: 0, beta: 1, alpha: 2 };
    const v = l.sort((a, b) => rank[a.version_type] - rank[b.version_type] || new Date(b.date_published) - new Date(a.date_published))[0]; return v ? this.mrFile(v) : null;
  }
  mrFile(v) { const f = v.files.find(x => x.primary) || v.files[0]; return { file: f.filename, url: f.url, hashes: f.hashes, version: v.version_number, project: v.project_id, versionId: v.id, deps: v.dependencies.filter(d => d.dependency_type === 'required' && (d.project_id || d.version_id)).map(d => ({ project: d.project_id, version: d.version_id })) }; }
  async info(source, project) {
    if (source === 'curseforge') { const m = (await this.cf('/mods/' + encodeURIComponent(project))).data; return { title: m.name, icon: m.logo?.thumbnailUrl || '', url: m.links?.websiteUrl || '' }; }
    const m = await this.json('https://api.modrinth.com/v2/project/' + encodeURIComponent(project)); return { id: m.id, title: m.title, icon: m.icon_url || '', url: `https://modrinth.com/project/${m.slug}` };
  }
  async install(id, { source, type, project }, seen = new Set(), dep = false) {
    const p = this.load(id); if (type === 'mod' && p.loader === 'vanilla') throw err('Dieses Profil hat keinen Mod-Loader. Stell es in den Profil-Optionen auf Fabric.');
    const m = await this.info(source, project).catch(e => { throw e.status === 404 ? err('Dieses Projekt gibt es nicht mehr.', 'none') : e; }), key = m.id || String(project); if (seen.has(key)) return []; seen.add(key);
    if (dep && Object.values(p.content).some(c => c.source === source && c.project === key)) return [];
    const v = await this.pick(source, type, key, p); if (!v) throw err(`${m.title} gibt es nicht für ${p.mc}${type === 'mod' ? ' mit ' + p.loader : ''}.`, 'none');
    if (!v.url) throw Object.assign(err(`Der Autor von ${m.title} erlaubt keine Downloads über andere Launcher. Lad die Datei auf der Seite und zieh sie ins Fenster.`, 'manual'), { url: m.url });
    this.emit('status', `${m.title} wird geladen`); const file = safeName(v.file), dest = this.file(id, type, file);
    await this.download(v.url, dest, v.hashes, v.headers);
    const q = this.load(id); // alte Datei desselben Projekts entfernen
    for (const [k, c] of Object.entries(q.content)) if (c.source === source && c.project === key && k !== `${type}/${file}`) { for (const s of ['', '.disabled']) fs.rmSync(this.file(id, type, k.slice(type.length + 1)) + s, { force: true }); delete q.content[k]; }
    fs.rmSync(dest + '.disabled', { force: true }); q.content[`${type}/${file}`] = { title: m.title, icon: m.icon, version: v.version, source, project: key }; this.save(q);
    const done = [m.title]; for (const d of v.deps) if (d.project) { try { done.push(...await this.install(id, { source, type: 'mod', project: d.project }, seen, true)); } catch (e) { if (e.code !== 'none') throw e; this.emit('warn', e.message); } }
    return done;
  }
  async performance(id) { const done = [], miss = []; for (const s of PERF) try { done.push(...await this.install(id, { source: 'modrinth', type: 'mod', project: s }, new Set(), true)); } catch (e) { if (e.code !== 'none') throw e; miss.push(s); } return { done, miss }; }
  /** Prüft alle Mods anhand ihrer Prüfsumme, auch selbst hineinkopierte. */
  async updates(id) {
    const p = this.load(id), h = {}; for (const c of this.content(id, 'mod')) if (!c.own && c.source !== 'curseforge') h[crypto.createHash('sha1').update(fs.readFileSync(this.file(id, 'mod', c.file))).digest('hex')] = c;
    if (!Object.keys(h).length) return []; const r = await this.json('https://api.modrinth.com/v2/version_files/update', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hashes: Object.keys(h), algorithm: 'sha1', loaders: this.mrLoaders(p.loader), game_versions: [p.mc] }) });
    return Object.entries(r).filter(([k, v]) => h[k] && !v.files.some(f => f.hashes.sha1 === k)).map(([k, v]) => ({ file: h[k].file, title: h[k].title, icon: h[k].icon, version: v.version_number, v: this.mrFile(v) }));
  }
  async applyUpdate(id, u) {
    const f = safeName(u.v.file), off = u.file.endsWith('.disabled'), old = this.file(id, 'mod', u.file); await this.download(u.v.url, this.file(id, 'mod', f) + (off ? '.disabled' : ''), u.v.hashes);
    const clean = u.file.replace(/\.disabled$/, ''); if (clean !== f) fs.rmSync(old, { force: true }); const p = this.load(id); delete p.content['mod/' + clean]; p.content['mod/' + f] = { title: u.title, icon: u.icon, version: u.version, source: 'modrinth', project: u.v.project }; this.save(p);
  }
  async modpack({ project }) {
    const m = await this.info('modrinth', project), l = await this.json(`https://api.modrinth.com/v2/project/${encodeURIComponent(project)}/version`), v = l.filter(x => x.files.some(f => f.filename.endsWith('.mrpack'))).sort((a, b) => (a.version_type !== 'release') - (b.version_type !== 'release') || new Date(b.date_published) - new Date(a.date_published))[0];
    if (!v) throw err('Dieses Modpack hat keine ladbare Datei.'); const f = v.files.find(x => x.primary && x.filename.endsWith('.mrpack')) || v.files.find(x => x.filename.endsWith('.mrpack')), tmp = path.join(this.data, 'cache', crypto.randomUUID() + '.mrpack');
    this.emit('status', `${m.title} wird geladen`); await this.download(f.url, tmp, f.hashes); try { return await this.mrpack(tmp, m.title); } finally { fs.rmSync(tmp, { force: true }); }
  }
  async mrpack(file, title) {
    const z = new Zip(file); let p; try {
      const j = z.get('modrinth.index.json', 32 << 20); if (!j) throw err('Das ist kein Modrinth-Modpack.'); const x = JSON.parse(j), d = x.dependencies || {}, loader = d['fabric-loader'] ? 'fabric' : d['quilt-loader'] ? 'quilt' : d.neoforge ? 'neoforge' : d.forge ? 'forge' : 'vanilla';
      const files = x.files.filter(f => f.env?.client !== 'unsupported'); for (const f of files) if (!f.downloads.some(u => this.packHost(u))) throw err('Das Modpack lädt von einer nicht erlaubten Seite.');
      p = await this.create({ name: title || x.name, mc: d.minecraft, loader }); p.loaderVersion = d[loader === 'fabric' || loader === 'quilt' ? loader + '-loader' : loader] || p.loaderVersion; this.save(p); const root = this.game(p.id);
      let n = 0; const queue = [...files], work = async () => { for (let f; (f = queue.shift());) { await this.download(f.downloads.find(u => this.packHost(u)), inside(root, f.path), f.hashes); this.emit('status', `Modpack: ${++n} von ${files.length} Dateien`); } };
      await Promise.all(Array.from({ length: 6 }, work));
      for (const pre of ['overrides/', 'client-overrides/']) for (const k of z.entries.keys()) if (k.startsWith(pre) && !k.endsWith('/')) { const t = inside(root, k.slice(pre.length)); fs.mkdirSync(path.dirname(t), { recursive: true }); fs.writeFileSync(t, z.get(k)); }
      return p;
    } catch (e) { if (p) this.removeDir(this.dir(p.id)); throw e; } finally { z.close(); }
  }
  packHost(u) { try { const x = new URL(u); return x.protocol === 'https:' && PACK_HOSTS.includes(x.hostname); } catch { return false; } }
  removeDir(d) { if (path.dirname(d) !== this.inst) throw err('Ungültiger Ordner'); fs.rmSync(d, { recursive: true, force: true }); }

  /** Kopie zum gleichzeitigen Spielen: Mods und Einstellungen, ohne Welten und Protokolle. */
  duplicate(id) {
    const p = this.load(id), base = p.id.replace(/-\d+$/, '').slice(0, 40); let n = 2; while (fs.existsSync(this.dir(`${base}-${n}`))) n++; const nid = `${base}-${n}`, skip = new Set(['saves', 'logs', 'screenshots', 'crash-reports', '.fabric', 'resources']), src = this.game(id);
    fs.mkdirSync(this.game(nid), { recursive: true }); for (const e of fs.readdirSync(src)) if (!skip.has(e)) fs.cpSync(path.join(src, e), path.join(this.game(nid), e), { recursive: true });
    const q = { ...p, id: nid, name: `${p.name.replace(/ \d+$/, '').slice(0, 36)} ${n}`, created: Date.now(), played: 0, time: 0, acc: null }; this.save(q); return q;
  }

  // ---- Übernehmen aus anderen Launchern ----
  importSources() {
    const a = path.dirname(this.mcDir), out = [], add = (label, dir) => { try { if (fs.statSync(dir).isDirectory()) out.push({ label, dir, mods: this.jars(path.join(dir, 'mods')) }); } catch { } };
    try { for (const n of fs.readdirSync(path.join(a, '.dawn', 'profiles'))) add('Dawn: ' + n, path.join(a, '.dawn', 'profiles', n, '.minecraft')); } catch { }
    add('Minecraft Launcher', this.mcDir); return out;
  }
  jars(d) { try { return fs.readdirSync(d).filter(f => f.endsWith('.jar')).length; } catch { return 0; } }
  importFrom(id, dir, what) {
    if (!this.importSources().some(s => s.dir === dir)) throw err('Unbekannte Quelle'); const root = this.game(id); let n = 0;
    const map = { mods: ['mods'], config: ['config'], packs: ['resourcepacks', 'shaderpacks'], settings: ['options.txt', 'servers.dat'] };
    for (const w of what) for (const e of map[w] || []) { const s = path.join(dir, e); if (!fs.existsSync(s)) continue;
      fs.cpSync(s, path.join(root, e), { recursive: true, force: true, dereference: true, filter: f => !/dawn-client.*\.jar/i.test(path.basename(f)) }); n++; }
    this.addMenu(this.load(id), false); return n;
  }
  screenshots(id) { const d = path.join(this.game(id), 'screenshots'); try { return fs.readdirSync(d).filter(f => /\.(png|jpg)$/i.test(f)).map(f => ({ file: f, path: path.join(d, f), at: fs.statSync(path.join(d, f)).mtimeMs })).sort((a, b) => b.at - a.at).slice(0, 60); } catch { return []; } }

  // ---- Start über den offiziellen Minecraft Launcher ----
  /** Richtet den Mod-Loader ein und liefert den Namen der Startversion. */
  async ensure(p) {
    const vdir = path.join(this.mcDir, 'versions'); let vid = p.mc;
    if (p.loader === 'fabric' || p.loader === 'quilt') {
      vid = `${p.loader}-loader-${p.loaderVersion}-${p.mc}`; const f = path.join(vdir, vid, vid + '.json');
      if (!fs.existsSync(f)) { this.emit('status', p.loader === 'fabric' ? 'Fabric wird eingerichtet' : 'Quilt wird eingerichtet'); const base = p.loader === 'fabric' ? 'https://meta.fabricmc.net/v2' : 'https://meta.quiltmc.org/v3', j = await this.json(`${base}/versions/loader/${encodeURIComponent(p.mc)}/${encodeURIComponent(p.loaderVersion)}/profile/json`); j.id = vid; this.writeJson(f, j); }
    } else if (p.loader !== 'vanilla') { const f = path.join(this.mcDir, 'launcher_profiles.json'); if (!fs.existsSync(f)) this.writeJson(f, { profiles: {}, settings: {}, version: 3 }); vid = await this.installForge(p, vdir); }
    this.addMenu(p, false); return vid;
  }
  markPlayed(id) { const p = this.load(id); p.played = Date.now(); this.save(p); this.cfg.last = id; this.saveCfg(); }
  addTime(id, ms) { try { const p = this.load(id); p.time = (p.time || 0) + ms; this.save(p); } catch { } }
  async prepare(id) {
    const p = this.load(id), prof = path.join(this.mcDir, 'launcher_profiles.json'); if (!fs.existsSync(prof)) throw err('Der offizielle Minecraft Launcher wurde nicht gefunden. Installier ihn und öffne ihn einmal, dann klappt der Start.', 'nolauncher');
    const vid = await this.ensure(p);
    const raw = fs.readFileSync(prof, 'utf8'); let d; try { d = JSON.parse(raw); } catch { throw err('launcher_profiles.json ist beschädigt. Öffne den Minecraft Launcher einmal und versuch es noch einmal.'); }
    const bak = path.join(this.data, 'launcher_profiles.sicherung.json'); if (!fs.existsSync(bak)) fs.writeFileSync(bak, raw);
    d.profiles ??= {}; const key = '06lt4-' + id, old = d.profiles[key] || {}, now = new Date().toISOString(), jvm = [`-Xmx${p.ram || this.cfg.ram}G`, p.jvm || this.cfg.jvm].filter(Boolean).join(' ');
    const neu = { ...old, name: '06lt4 · ' + p.name, type: 'custom', created: old.created || now, lastUsed: now, icon: this.icon, lastVersionId: vid, gameDir: this.game(id), javaArgs: jvm };
    const changed = ['name', 'lastVersionId', 'gameDir', 'javaArgs'].some(k => old[k] !== neu[k]); d.profiles[key] = neu; this.writeJson(prof, d);
    this.markPlayed(id); return { changed, name: neu.name };
  }
  removeFromLauncher(id) { const f = path.join(this.mcDir, 'launcher_profiles.json'), d = this.readJson(f); if (d?.profiles?.['06lt4-' + id]) { delete d.profiles['06lt4-' + id]; this.writeJson(f, d); } }
  async installForge(p, vdir) {
    const neo = p.loader === 'neoforge', v = p.loaderVersion, has = () => { let l = []; try { l = fs.readdirSync(vdir); } catch { } return l.find(n => (neo ? n === 'neoforge-' + v : n.toLowerCase().includes('forge') && !n.startsWith('neoforge') && n.includes(p.mc) && n.includes(v)) && fs.existsSync(path.join(vdir, n, n + '.json'))); };
    if (has()) return has(); const java = await this.java(); if (!java) throw err('Für Forge und NeoForge brauche ich Java. Starte Minecraft 1.21 einmal im offiziellen Launcher, dann ist es da.');
    this.emit('status', (neo ? 'NeoForge' : 'Forge') + ' wird eingerichtet, das dauert ein bis zwei Minuten'); const full = `${p.mc}-${v}`, urls = neo ? [`https://maven.neoforged.net/releases/net/neoforged/neoforge/${v}/neoforge-${v}-installer.jar`] : [full, `${full}-${p.mc}`].map(x => `https://maven.minecraftforge.net/net/minecraftforge/forge/${x}/forge-${x}-installer.jar`);
    const jar = path.join(this.data, 'cache', `${p.loader}-${p.mc}-${v}.jar`); let last; if (!fs.existsSync(jar)) for (const u of urls) try { await this.download(u, jar); last = null; break; } catch (e) { last = e; } if (last) throw last;
    const run = a => new Promise(r => { const c = spawn(java, ['-jar', jar, ...a], { cwd: path.dirname(jar), stdio: 'ignore', windowsHide: true }); c.on('exit', r); c.on('error', () => r(-1)); });
    await run(['--installClient', this.mcDir]);
    if (!has()) { this.emit('status', 'Im Forge-Fenster auf „OK“ klicken'); await run([]); } // ältere Installer können nur mit Fenster
    if (!has()) throw err('Die Einrichtung von ' + (neo ? 'NeoForge' : 'Forge') + ' hat nicht geklappt.'); return has();
  }
  async java() {
    const e = this.env, exe = this.platform === 'win32' ? 'java.exe' : 'java', roots = [e.LOCALAPPDATA && path.join(e.LOCALAPPDATA, 'Packages/Microsoft.4297127D64EC6_8wekyb3d8bbwe/LocalCache/Local/runtime'), path.join(this.mcDir, 'runtime'), e['ProgramFiles(x86)'] && path.join(e['ProgramFiles(x86)'], 'Minecraft Launcher/runtime'), path.join(os.homedir(), '.jdks'), e.ProgramFiles && path.join(e.ProgramFiles, 'Java'), e.ProgramFiles && path.join(e.ProgramFiles, 'Eclipse Adoptium')].filter(Boolean);
    const c = [e.JAVA_HOME && path.join(e.JAVA_HOME, 'bin', exe)].filter(Boolean), walk = (d, n) => { if (fs.existsSync(path.join(d, 'bin', exe))) { c.push(path.join(d, 'bin', exe)); return; } if (n) try { for (const x of fs.readdirSync(d, { withFileTypes: true })) if (x.isDirectory()) walk(path.join(d, x.name), n - 1); } catch { } }; roots.forEach(r => walk(r, 4));
    for (const j of c) { const rel = path.join(j, '..', '..', 'release'); let m = 0; try { m = +(fs.readFileSync(rel, 'utf8').match(/JAVA_VERSION="(?:1\.)?(\d+)/) || [])[1]; } catch { } if (m >= 17) return j; } return c[0] || null;
  }
  run(cmd, args) { return new Promise(r => execFile(cmd, args, { windowsHide: true, timeout: 15000 }, (e, o) => r(e ? '' : String(o)))); }
  async launcherRunning() { if (this.platform !== 'win32') return false; const o = await this.run('tasklist', ['/FO', 'CSV', '/NH']); return /"(Minecraft|MinecraftLauncher)\.exe"/i.test(o); }
  async closeLauncher() { for (const n of ['Minecraft.exe', 'MinecraftLauncher.exe']) await this.run('taskkill', ['/IM', n]); for (let i = 0; i < 12; i++) { if (!await this.launcherRunning()) return true; await new Promise(r => setTimeout(r, 500)); } return false; }
  async openLauncher() {
    if (this.platform !== 'win32') throw err('Der Start klappt nur unter Windows.');
    const id = (await this.run('powershell', ['-NoProfile', '-Command', "(Get-StartApps | Where-Object { $_.Name -eq 'Minecraft Launcher' -or $_.AppID -like 'Microsoft.4297127D64EC6*' } | Select-Object -First 1).AppID"])).trim(), e = this.env;
    if (id) { spawn('explorer.exe', ['shell:AppsFolder\\' + id], { detached: true, stdio: 'ignore' }).unref(); return; }
    const x = [e['ProgramFiles(x86)'] && path.join(e['ProgramFiles(x86)'], 'Minecraft Launcher', 'MinecraftLauncher.exe'), 'C:\\XboxGames\\Minecraft Launcher\\Content\\Minecraft.exe'].filter(Boolean).find(f => fs.existsSync(f));
    if (!x) throw err('Der offizielle Minecraft Launcher wurde nicht gefunden.', 'nolauncher'); spawn(x, [], { detached: true, stdio: 'ignore' }).unref();
  }
}
module.exports = { Core, cmp, safeName, inside, TYPES };
