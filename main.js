const { app, BrowserWindow, ipcMain, shell, dialog, safeStorage, protocol, net: enet, Menu } = require('electron');
const path = require('path'), fs = require('fs'), fsp = fs.promises, os = require('os'), { pathToFileURL } = require('url');
const net = require('./lib/net'), { Store } = require('./lib/store'), { Auth } = require('./lib/auth'), { Minecraft, cmp } = require('./lib/mc'), { Launcher, toOfficial, splitHost } = require('./lib/launch'), { Content, DIR } = require('./lib/content'), { ping } = require('./lib/ping'), { Bilder } = require('./lib/bilder');
const NAME = '06lt4 Client', dev = !app.isPackaged; app.setName(NAME); app.setAppUserModelId('de.lt06.launcher');
if (dev && process.env.LT4_MOCK) net.setMock(process.env.LT4_MOCK);
const root = dev && process.env.LT4_HOME || path.join(app.getPath('appData'), '.06lt4'); try { const old = path.join(app.getPath('appData'), '.zenit'); if (!dev && !fs.existsSync(root) && fs.existsSync(old)) fs.renameSync(old, root); } catch {}
app.setPath('userData', path.join(root, 'fenster'));
protocol.registerSchemesAsPrivileged([{ scheme: 'lt4', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
if (!app.requestSingleInstanceLock()) app.quit();
let bilder, win, store, mc, auth, game, content; const busy = new Map(), installing = new Map();
const send = (t, d) => { if (win && !win.isDestroyed()) win.webContents.send('ev', t, d); };
let timer; const changed = () => { clearTimeout(timer); timer = setTimeout(() => send('state', state()), 30); };
const state = () => ({ cfg: store.cfg, profiles: store.d.profiles.map(p => ({ ...p, menuOk: menuOk(p) })), folders: store.d.folders, servers: store.d.servers, notes: store.d.notes, skins: store.d.skins, accounts: auth.public(), running: game.list(), sessions: game.sessions(), busy: Object.fromEntries(busy), mem: Math.floor(os.totalmem() / 2 ** 20), version: app.getVersion(), root, platform: process.platform });
function note(kind, title, text, profile) { store.d.notes.unshift({ id: store.id(), kind, title, text, profile, time: Date.now(), seen: false }); store.d.notes.length = Math.min(store.d.notes.length, 40); store.save(); }
/** Fortschritt für ein Profil, höchstens 15 Mal pro Sekunde */
function progress(id) { let last = 0, lt = ''; return (text, d, n) => { const now = Date.now(), v = { text, done: d || 0, total: n || 0 }; busy.set(id, v); if (now - last < 66 && text === lt && d !== n) return; last = now; lt = text; send('progress', { id, ...v }); }; }
async function work(id, fn) { if (busy.has(id)) throw new Error('Hier läuft schon etwas. Warte kurz.'); const on = progress(id); on('Vorbereiten', 0, 0); try { return await fn(on); } finally { busy.delete(id); send('progress', { id, text: null }); changed(); } }
const sharedDir = p => path.join(root, 'gemeinsam', cmp(p.mc, '1.13') >= 0 || /^\d\dw/.test(p.mc) ? 'neu' : 'alt');
async function sync(p, out) { if (!store.cfg.syncOptions || !p.sync) return; const s = sharedDir(p), g = store.game(p.id); await fsp.mkdir(s, { recursive: true }); for (const n of ['options.txt', 'servers.dat', 'config/06lt4-client.properties']) { const [a, b] = out ? [path.join(g, n), path.join(s, n)] : [path.join(s, n), path.join(g, n)]; if (fs.existsSync(a)) { await fsp.mkdir(path.dirname(b), { recursive: true }); await fsp.copyFile(a, b).catch(() => {}); } } }
/** Mod-Menü (rechte Umschalttaste): läuft mit Fabric von 1.14 bis 26.2 */
const MENU = '06lt4-client-2.0.2.jar', FARBE = { polar: '58b8ff', mint: '3fe0b0', violet: 'a98bff', rose: 'ff86b3', sun: 'ffcb4d', coral: 'ff7f66', snow: 'e8eef8' };
const menuOk = p => p.loader === 'fabric' && /^\d+(\.\d+)+$/.test(p.mc) && cmp(p.mc, '1.14') >= 0 && cmp(p.mc, '26.3') < 0;
const bild = () => bilder.get(store.cfg.scene, 0, 1024).catch(() => null);
async function menuFile(p) { if (!p.menu || !menuOk(p)) return []; const to = mc.p('client', MENU), from = path.join(__dirname, 'res', MENU), a = await fsp.stat(from), b = await fsp.stat(to).catch(() => null); if (b?.size !== a.size) { await fsp.mkdir(path.dirname(to), { recursive: true }); await fsp.copyFile(from, to); } return [to]; }
async function pick(o) { const r = await dialog.showOpenDialog(win, o); return r.canceled ? null : r.filePaths; }
const running = id => game.list().filter(r => r.profile === id), idle = id => { if (running(id).length) throw new Error('Schließ zuerst Minecraft für dieses Profil.'); if (busy.has(id)) throw new Error('Hier läuft gerade ein Download.'); };
const FIELDS = { name: v => String(v).trim().slice(0, 48) || 'Profil', icon: v => String(v).slice(0, 4e5), banner: v => String(v).slice(0, 3e6), folder: v => v && store.d.folders.some(f => f.id === v) ? v : null, pinned: Boolean, perf: Boolean, menu: Boolean, sync: Boolean, ram: v => Math.max(0, Math.min(65536, v | 0)), jvm: v => String(v).slice(0, 2000), java: v => String(v).slice(0, 500), width: v => Math.max(0, Math.min(16000, v | 0)), height: v => Math.max(0, Math.min(16000, v | 0)), fullscreen: v => v == null ? null : !!v };
const officialDir = () => process.platform === 'win32' ? path.join(app.getPath('appData'), '.minecraft') : process.platform === 'darwin' ? path.join(app.getPath('appData'), 'minecraft') : path.join(os.homedir(), '.minecraft');

const api = {
  state: () => state(),
  win: a => { if (a === 'min') win.minimize(); else if (a === 'max') win.isMaximized() ? win.unmaximize() : win.maximize(); else if (a === 'close') win.close(); },
  link: u => { if (/^https:\/\//.test(u)) return shell.openExternal(u); },
  cfg: o => { for (const k of Object.keys(o)) if (k in store.cfg) store.cfg[k] = o[k]; store.save(); },
  // Konten
  login: async () => { const f = await auth.begin(); auth.finish().then(a => { store.cfg.activeAccount = a.id; store.save(); note('ok', 'Angemeldet', `Willkommen, ${a.name}!`); send('login', { ok: a.name }); }, e => send('login', { error: e.message, code: e.code })); return f; },
  loginCancel: () => auth.cancel(),
  logout: id => { auth.remove(id); if (store.cfg.activeAccount === id) store.cfg.activeAccount = auth.list[0]?.id || null; store.save(); },
  account: id => { auth.get(id); store.cfg.activeAccount = id; store.save(); },
  // Skins
  skinPick: async () => { const f = await pick({ title: 'Skin auswählen', filters: [{ name: 'Skin', extensions: ['png'] }], properties: ['openFile'] }); if (!f) return null; const b = await fsp.readFile(f[0]); checkSkin(b); return { name: path.basename(f[0], '.png'), img: 'data:image/png;base64,' + b.toString('base64') }; },
  skinSave: s => { const b = Buffer.from(String(s.img).split(',')[1] || '', 'base64'); checkSkin(b); const old = store.d.skins.find(x => x.id === s.id); if (old) Object.assign(old, { name: String(s.name).slice(0, 40), slim: !!s.slim }); else store.d.skins.unshift({ id: store.id(), name: String(s.name || 'Skin').slice(0, 40), slim: !!s.slim, img: 'data:image/png;base64,' + b.toString('base64') }); store.save(); },
  skinDelete: id => { store.d.skins = store.d.skins.filter(s => s.id !== id); store.save(); },
  skinUse: async id => { const s = store.d.skins.find(s => s.id === id); await auth.setSkin(store.cfg.activeAccount, Buffer.from(s.img.split(',')[1], 'base64'), s.slim); },
  cape: id => auth.setCape(store.cfg.activeAccount, id),
  lookRefresh: () => auth.refreshLook(store.cfg.activeAccount),
  // Versionen
  scenes: () => bilder.list(),
  versions: () => mc.versions(), loaders: (l, v) => mc.loaders(l, v),
  // Profile
  create: async o => { const v = await mc.versions(); if (!v.list.some(x => x.id === o.mc)) throw new Error('Diese Minecraft-Version gibt es nicht.'); return store.create(o).id; },
  edit: (id, o) => { const p = store.profile(id); for (const [k, v] of Object.entries(o)) if (FIELDS[k]) p[k] = FIELDS[k](v); store.save(); },
  setVersion: async (id, o) => { idle(id); const p = store.profile(id); Object.assign(p, { mc: o.mc, loader: o.loader, loaderVersion: o.loaderVersion || '' }); store.save(); },
  duplicate: async id => { const p = store.profile(id); const n = store.create({ ...p, name: p.name + ' (Kopie)' }); await fsp.cp(store.game(id), store.game(n.id), { recursive: true }); Object.assign(n, { ram: p.ram, jvm: p.jvm, java: p.java, width: p.width, height: p.height, fullscreen: p.fullscreen, content: structuredClone(p.content) }); store.save(); return n.id; },
  delete: async id => { idle(id); const p = store.profile(id); if (fs.existsSync(store.dir(id))) await shell.trashItem(store.dir(id)); store.d.profiles = store.d.profiles.filter(x => x !== p); store.save(); },
  move: (id, folder, before) => { const p = store.profile(id), l = store.d.profiles; l.splice(l.indexOf(p), 1); p.folder = FIELDS.folder(folder); const i = before ? l.findIndex(x => x.id === before) : -1; l.splice(i < 0 ? l.length : i, 0, p); store.save(); },
  folder: o => { const f = store.d.folders; if (o.delete) { store.d.folders = f.filter(x => x.id !== o.id); for (const p of store.d.profiles) if (p.folder === o.id) p.folder = null; } else if (o.id) { const x = f.find(x => x.id === o.id); if (o.name) x.name = String(o.name).slice(0, 40); if ('closed' in o) x.closed = !!o.closed; if (o.up) { const i = f.indexOf(x); if (i > 0) f.splice(i - 1, 0, f.splice(i, 1)[0]); } } else f.push({ id: store.id(), name: String(o.name || 'Neuer Ordner').slice(0, 40) }); store.save(); },
  image: async () => { const f = await pick({ title: 'Bild auswählen', filters: [{ name: 'Bilder', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }], properties: ['openFile'] }); if (!f) return null; if ((await fsp.stat(f[0])).size > 2e7) throw new Error('Das Bild ist zu groß (höchstens 20 MB).'); const e = path.extname(f[0]).slice(1).toLowerCase(); return `data:image/${e === 'jpg' ? 'jpeg' : e};base64,` + (await fsp.readFile(f[0])).toString('base64'); },
  open: async (id, sub) => { const g = store.game(id), d = sub ? Store.inside(g, sub) : g; await fsp.mkdir(d, { recursive: true }); return shell.openPath(d); },
  bedrock: () => { if (process.platform !== 'win32') throw new Error('Minecraft Bedrock gibt es nur für Windows.'); return shell.openExternal('minecraft://').catch(() => { throw new Error('Minecraft Bedrock ist nicht installiert.'); }); },
  openRoot: () => shell.openPath(root),
  // Spielen
  play: (id, o = {}) => play(id, o), stop: key => game.stop(key), stopProfile: id => running(id).forEach(r => game.stop(r.key)),
  repair: id => { idle(id); return work(id, async on => { const p = store.profile(id); for (const d of ['libraries', 'versions', 'runtime']) if (!game.list().length) await fsp.rm(mc.p(d), { recursive: true, force: true }); await mc.install(p, on, p.java || store.cfg.java); }); },
  official: id => work(id, async on => { const p = store.profile(id), inst = await mc.install(p, on, 'java'), perf = await content.perfFiles(p, (d, n) => on('Leistungspaket', d, n)).catch(() => []); perf.unshift(...await menuFile(p)); await sync(p); await toOfficial(store, mc, p, inst, perf, officialDir(), await bild()); await openOfficial(); }),
  logs: id => { const l = game.log(id); return l ? { key: l.key, lines: l.lines } : null; },
  focus: key => focus(key), stopAll: () => game.list().forEach(r => game.stop(r.key)),
  logUpload: async id => { const l = game.log(id); if (!l) throw new Error('Es gibt noch keine Logs.'); const home = os.homedir().split(path.sep).pop(), t = l.lines.map(x => x[1]).join('\n').split(home).join('***').replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '*.*.*.*').slice(-9e6); const r = await net.json('https://api.mclo.gs/1/log', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ content: t }).toString() }); if (!r?.success) throw new Error('mclo.gs hat die Logs nicht angenommen.'); return r.url; },
  // Inhalte
  search: o => content.search(o), cats: () => content.cats(), project: id => content.project(id), projectVersions: (id, pid, type) => content.projectVersions(id, pid && store.profile(pid), type),
  install: (pid, id, type, o) => work(pid + ':' + id, () => content.install(pid, id, type, o)),
  list: (id, type) => content.list(id, type), toggle: (id, t, f, on) => content.toggle(id, t, f, on), remove: (id, t, f) => content.remove(id, t, f, x => shell.trashItem(x)), add: (id, t, f) => content.add(id, t, f),
  addPick: async (id, t) => { const f = await pick({ title: 'Dateien hinzufügen', filters: [{ name: t === 'mod' ? 'Mods' : 'Pakete', extensions: [t === 'mod' ? 'jar' : 'zip'] }], properties: ['openFile', 'multiSelections'] }); return f ? content.add(id, t, f) : 0; },
  updates: (id, t) => content.updates(id, t), update: (id, t, u) => { return content.update(id, t, u); }, perf: async id => (await content.perf(store.profile(id))).map(({ f, ...x }) => x),
  worlds: id => content.worlds(id), worldDelete: async (id, n) => { idle(id); await shell.trashItem(Store.inside(path.join(store.game(id), 'saves'), n)); },
  worldBackup: async (id, n) => { idle(id); const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), n + '.zip'), filters: [{ name: 'Zip', extensions: ['zip'] }] }); if (r.canceled) return false; const Z = require('adm-zip'), z = new Z(), d = Store.inside(path.join(store.game(id), 'saves'), n); z.addLocalFolder(d, n); await fsp.writeFile(r.filePath, z.toBuffer()); return true; },
  shots: id => content.shots(id), shotDelete: (id, n) => shell.trashItem(Store.inside(path.join(store.game(id), 'screenshots'), n)), shotShow: (id, n) => shell.showItemInFolder(Store.inside(path.join(store.game(id), 'screenshots'), n)), shotCopy: (id, n) => { const { clipboard, nativeImage } = require('electron'); clipboard.writeImage(nativeImage.createFromPath(Store.inside(path.join(store.game(id), 'screenshots'), n))); },
  modpack: (id, v) => work('pack:' + id, async on => { const p = await content.packFromModrinth(id, v, on); note('ok', 'Modpack installiert', store.profile(p).name, p); return p; }),
  importPick: async kind => { const f = await pick(kind === 'dir' ? { title: 'Minecraft-Ordner auswählen', properties: ['openDirectory', 'showHiddenFiles'] } : { title: 'Modpack auswählen', filters: [{ name: 'Modpack', extensions: ['mrpack'] }], properties: ['openFile'] }); if (!f) return null; return kind === 'dir' ? { info: await content.inspect(f[0]) } : { id: await api.importFile(f[0]) }; },
  importFile: f => { if (fs.statSync(f).isDirectory()) return content.inspect(f).then(info => ({ info })); if (!/\.mrpack$/i.test(f)) throw new Error('Hier gehen .mrpack-Dateien oder ein Minecraft-Ordner.'); return work('import', on => content.packFile(f, on)); },
  importDir: async (info, o) => { const i = await content.inspect(info.dir); return work('import', async on => { on('Dateien kopieren', 0, 0); return content.importDir(i, o); }); },
  export: async (id, worlds) => { const p = store.profile(id), r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), p.name.replace(/[<>:"/\\|?*]/g, '') + '.mrpack'), filters: [{ name: 'Modpack', extensions: ['mrpack'] }] }); if (r.canceled) return false; await content.export(id, r.filePath, worlds); return true; },
  // Server
  server: o => { const l = store.d.servers; if (o.delete) store.d.servers = l.filter(s => s.id !== o.id); else { const a = String(o.address || '').trim(); splitHost(a); const x = { name: String(o.name || a).trim().slice(0, 40), address: a, profile: o.profile || null }; if (o.id) Object.assign(l.find(s => s.id === o.id), x); else l.push({ id: store.id(), ...x }); } store.save(); },
  ping: a => ping(a).catch(() => ({ online: false })),
  javaPick: async () => { const f = await pick({ title: 'Java auswählen', properties: ['openFile'], filters: process.platform === 'win32' ? [{ name: 'Java', extensions: ['exe'] }] : [] }); return f?.[0] || null; },
  seen: () => { store.d.notes.forEach(n => n.seen = true); store.save(); }, clearNotes: () => { store.d.notes = []; store.save(); }
};
function checkSkin(b) { const ok = b.length > 24 && b.readUInt32BE(0) === 0x89504e47, w = ok && b.readUInt32BE(16), h = ok && b.readUInt32BE(20); if (w !== 64 || (h !== 64 && h !== 32)) throw new Error('Ein Skin muss ein PNG mit 64×64 Pixeln sein.'); }
/** Holt das Fenster eines laufenden Spiels nach vorne */
function focus(key) {
  const r = game.running.get(key); if (!r) throw new Error('Dieses Spiel läuft nicht mehr.'); if (process.platform !== 'win32') throw new Error('Fenster nach vorne holen geht nur unter Windows.');
  const ps = `Add-Type -Name W -Namespace L -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h,int c);[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);'; $h=(Get-Process -Id ${r.child.pid | 0}).MainWindowHandle; if($h -eq 0){exit 2}; if([L.W]::IsIconic($h)){[void][L.W]::ShowWindowAsync($h,9)}; if(-not [L.W]::SetForegroundWindow($h)){[void](New-Object -ComObject WScript.Shell).AppActivate(${r.child.pid | 0})}`;
  return new Promise((ok, no) => { const c = require('child_process').spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(ps, 'utf16le').toString('base64')], { windowsHide: true, stdio: 'ignore' }); c.on('error', () => no(new Error('Das Fenster ließ sich nicht öffnen.'))); c.on('close', x => x ? no(new Error('Das Fenster ist noch nicht da. Minecraft lädt noch.')) : ok()); });
}
async function openOfficial() {
  if (process.platform === 'win32') { for (const f of [path.join(process.env['ProgramFiles(x86)'] || '', 'Minecraft Launcher', 'MinecraftLauncher.exe'), path.join(process.env.ProgramFiles || '', 'Minecraft Launcher', 'MinecraftLauncher.exe')]) if (fs.existsSync(f)) { await shell.openPath(f); return; } require('child_process').spawn('explorer.exe', ['shell:AppsFolder\\Microsoft.4297127D64EC6_8wekyb3d8bbwe!Minecraft'], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref(); }
  else if (process.platform === 'darwin') await shell.openPath('/Applications/Minecraft.app');
}
async function play(id, o) {
  const p = store.profile(id); if (running(id).length && !o.another) throw new Error('Dieses Profil läuft schon.');
  return work(id, async on => {
    const need = game.list().reduce((n, r) => n + (game.running.get(r.key)?.ram || 0), 0) + (p.ram || store.cfg.ram); if (game.list().length && need > os.totalmem() / 2 ** 20 * .85) send('toast', { kind: 'warn', text: `Alle Fenster zusammen dürfen ${(need / 1024).toFixed(1).replace('.', ',')} GB Arbeitsspeicher nutzen. Das ist viel für deinen PC. Stell im Profil weniger RAM ein, wenn es ruckelt.` });
    on('Anmelden', 0, 0); const acc = await auth.session(o.account || store.cfg.activeAccount);
    const inst = await mc.install(p, on, p.java || store.cfg.java || null); let perf = [];
    try { perf = await content.perfFiles(p, (d, n) => on('Leistungspaket', d, n)); } catch { send('toast', { kind: 'warn', text: 'Das Leistungspaket konnte nicht geladen werden. Das Spiel startet ohne.' }); }
    perf = [...await menuFile(p), ...perf]; if (!running(id).length) await sync(p); on('Minecraft startet', 1, 1); const key = await game.start(p, inst, acc, { ...o, perf, farbe: FARBE[store.cfg.accent], bild: await bild() }); p.lastPlayed = Date.now(); store.save();
    if (game.list().length > 1) return key; if (store.cfg.onPlay === 'min') win.minimize(); else if (store.cfg.onPlay === 'close') setTimeout(() => win.hide(), 1500); return key;
  });
}
function create() {
  win = new BrowserWindow({ width: 1280, height: 780, minWidth: 980, minHeight: 620, frame: false, show: false, backgroundColor: '#0b0e14', icon: path.join(__dirname, 'ui', 'icon.png'), webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false } });
  win.loadURL('lt4://app/index.html'); win.once('ready-to-show', () => win.show()); win.webContents.setWindowOpenHandler(({ url }) => { api.link(url); return { action: 'deny' }; }); win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('maximize', () => send('max', true)); win.on('unmaximize', () => send('max', false));
}
app.on('second-instance', () => { if (win) { win.show(); if (win.isMinimized()) win.restore(); win.focus(); } }); app.on('window-all-closed', () => app.quit());
app.whenReady().then(() => {
  Menu.setApplicationMenu(null); store = new Store(root); store.onChange = changed; mc = new Minecraft(store.mc); content = new Content(store, mc); bilder = new Bilder(mc, (b, w) => { const { nativeImage } = require('electron'), i = nativeImage.createFromBuffer(b), s = i.getSize(); if (!s.width) throw new Error('Bild defekt'); return (s.width > w ? i.resize({ width: w, quality: 'best' }) : i).toJPEG(88); });
  const enc = safeStorage.isEncryptionAvailable(); auth = new Auth(path.join(root, 'konten.dat'), { enc: t => enc ? safeStorage.encryptString(t).toString('base64') : 'klar:' + t, dec: t => t.startsWith('klar:') ? t.slice(5) : safeStorage.decryptString(Buffer.from(t, 'base64')) }); auth.onChange = changed;
  game = new Launcher(store, mc, (t, d) => {
    if (t === 'running') return changed(); send(t, d);
    if (t === 'exit') { const p = store.d.profiles.find(p => p.id === d.profile); if (p) { p.playtime += d.ms; sync(p, true); if (d.crashed) note('bad', `${p.name} ist abgestürzt`, d.hint || 'Schau in die Logs, dort steht der Grund.', p.id); store.save(); } if (!win.isVisible()) win.show(); else if (store.cfg.onPlay === 'min' && !game.running.size) win.restore(); }
  });
  // lt4://app = Oberfläche, lt4://shot/<profil>/<bild> = Screenshots
  protocol.handle('lt4', async req => { try { const u = new URL(req.url), a = decodeURIComponent(u.pathname).slice(1); let f; const pic = u.host === 'app' && a.startsWith('bild/'); if (pic) { const [, id, n] = a.split('/'); f = await bilder.get(id, Math.min(5, n | 0), +u.searchParams.get('b') === 640 ? 640 : 1024); } else if (u.host === 'app') f = Store.inside(path.join(__dirname, 'ui'), a); else if (u.host === 'shot') { const [id, n] = a.split('/'); f = Store.inside(path.join(store.game(id), 'screenshots'), path.basename(n)); } else return new Response('', { status: 404 }); if (pic) return new Response(await fsp.readFile(f), { headers: { 'Content-Type': 'image/jpeg' } }); return enet.fetch(pathToFileURL(f).toString()); } catch { return new Response('', { status: 404 }); } });
  ipcMain.handle('api', async (e, n, a) => { if (e.senderFrame !== win.webContents.mainFrame || !Object.hasOwn(api, n)) return { error: 'Unbekannt' }; try { return { ok: await api[n](...a) }; } catch (x) { if (dev) console.error(n, x); return { error: x.code === 'ENOSPC' ? 'Deine Festplatte ist voll.' : x.code === 'EBUSY' || x.code === 'EPERM' ? 'Eine Datei wird gerade benutzt. Schließ Minecraft und versuch es nochmal.' : x.message, code: x.code }; } });
  create();
});
