const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage, nativeImage, session, Menu } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os'); const { Core } = require('./lib/core'), { Auth } = require('./lib/auth'), { Launcher } = require('./lib/launch');
const test = process.env.LT4_TEST; if (test) app.setPath('userData', test);
if (!app.requestSingleInstanceLock()) app.quit();
app.setAppUserModelId('de.06lt4.client');
let win, core, auth, game;
const res = f => path.join(process.resourcesPath && app.isPackaged ? process.resourcesPath : path.join(__dirname, 'res'), f);

function secret(dir) {
  const f = path.join(dir, 'curseforge.key');
  return { get: () => { try { return safeStorage.decryptString(fs.readFileSync(f)); } catch { return ''; } },
    set: k => { if (!k) return fs.rmSync(f, { force: true }); if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows kann den Schlüssel gerade nicht sicher speichern.'); fs.writeFileSync(f, safeStorage.encryptString(k)); } };
}
// Konten liegen verschlüsselt (Windows-Datenschutz) auf der Platte.
function vault(dir) { const f = path.join(dir, 'konten.dat'); return { get: () => { try { return JSON.parse(safeStorage.decryptString(fs.readFileSync(f))); } catch { return null; } }, set: v => { if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows kann die Anmeldung gerade nicht sicher speichern.'); fs.writeFileSync(f + '.tmp', safeStorage.encryptString(JSON.stringify(v))); fs.renameSync(f + '.tmp', f); } }; }
const send = (t, m) => win && !win.isDestroyed() && win.webContents.send('event', t, m);
const https = u => { const x = new URL(u); if (x.protocol !== 'https:') throw new Error('Adresse nicht erlaubt'); return x.href; };
const api = {
  state: () => ({ profiles: core.list(), cfg: core.cfg, cf: !!core.secret.get(), mcDir: core.mcDir, mcOk: fs.existsSync(path.join(core.mcDir, 'launcher_profiles.json')), ram: Math.floor(os.totalmem() / 2 ** 30), version: app.isPackaged ? app.getVersion() : require('./package.json').version, accounts: auth.accounts(), running: [...game.running.keys()] }),
  versions: () => core.versions(), loaders: mc => core.loaders(mc), create: o => core.create(o), update: (id, c) => core.update(id, c), changeVersion: (id, c) => core.changeVersion(id, c),
  remove: async id => { const d = core.dir(id); core.load(id); core.removeFromLauncher(id); await shell.trashItem(d); },
  setCfg: c => core.setCfg({ ram: c.ram, jvm: c.jvm, last: c.last, accent: c.accent, direct: c.direct, clientId: c.clientId }), content: (id, t) => core.content(id, t), toggle: (id, t, f) => core.toggle(id, t, f),
  removeContent: async (id, t, f) => { await shell.trashItem(core.file(id, t, f)); const p = core.load(id); delete p.content[t + '/' + f.replace(/\.disabled$/, '')]; core.save(p); },
  addMenu: id => core.addMenu(core.load(id), true), addFiles: (id, f) => core.addFiles(id, f.filter(x => typeof x === 'string')),
  pickFiles: async id => { const r = await dialog.showOpenDialog(win, { title: 'Dateien hinzufügen', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Mods, Texturen, Shader', extensions: ['jar', 'zip'] }] }); return r.canceled ? 0 : core.addFiles(id, r.filePaths); },
  pickPack: async () => { const r = await dialog.showOpenDialog(win, { title: 'Modpack öffnen', properties: ['openFile'], filters: [{ name: 'Modrinth-Modpack', extensions: ['mrpack'] }] }); return r.canceled ? null : core.mrpack(r.filePaths[0]); },
  pickMc: async () => { const r = await dialog.showOpenDialog(win, { title: '.minecraft-Ordner wählen', properties: ['openDirectory'] }); if (r.canceled) return null; core.setCfg({ mcDir: r.filePaths[0] }); return r.filePaths[0]; },
  search: q => core.search(q), install: (id, q) => core.install(id, q), modpack: q => core.modpack(q), performance: id => core.performance(id), updates: id => core.updates(id), applyUpdate: (id, u) => core.applyUpdate(id, u),
  importSources: () => core.importSources(), importFrom: (id, d, w) => core.importFrom(id, d, w),
  setCfKey: k => { core.secret.set(String(k || '').trim()); return !!core.secret.get(); },
  shots: id => core.screenshots(id).map(s => { const i = nativeImage.createFromPath(s.path); return { file: s.file, at: s.at, thumb: i.isEmpty() ? '' : i.resize({ width: 420 }).toDataURL() }; }),
  openShot: (id, f) => shell.openPath(path.join(core.game(id), 'screenshots', path.basename(f))),
  openDir: (id, sub) => { const d = path.join(core.game(id), ['mods', 'resourcepacks', 'shaderpacks', 'screenshots', 'logs', 'saves'].includes(sub) ? sub : ''); fs.mkdirSync(d, { recursive: true }); return shell.openPath(d); },
  openLog: id => { const f = path.join(core.game(id), 'logs', 'latest.log'); if (!fs.existsSync(f)) throw new Error('Noch kein Protokoll da. Starte das Profil zuerst einmal.'); return shell.openPath(f); },
  openUrl: u => shell.openExternal(https(u)),
  play: async (id, mode) => { const r = await core.prepare(id); if (r.changed && !mode && await core.launcherRunning()) return { running: true, ...r }; if (mode === 'restart' && !await core.closeLauncher()) throw new Error('Der Minecraft Launcher ließ sich nicht schließen. Schließ ihn von Hand und starte noch einmal.'); await core.openLauncher(); return r; },
  login: async () => { const a = await auth.login(c => send('code', c)); return { id: a.id, name: a.name }; }, cancelLogin: () => auth.cancel(), selectAccount: id => auth.select(id), removeAccount: id => auth.remove(id),
  setSkin: async slim => { if (!auth.current()) throw Object.assign(new Error('Melde dich zuerst an.'), { code: 'login' }); const r = await dialog.showOpenDialog(win, { title: 'Skin wählen', properties: ['openFile'], filters: [{ name: 'Skin (PNG)', extensions: ['png'] }] }); if (r.canceled) return false; await auth.setSkin(fs.readFileSync(r.filePaths[0]), !!slim); return true; },
  duplicate: id => core.duplicate(id), stop: id => game.stop(id),
  direct: async id => {
    const p = core.load(id), s = await auth.session(p.acc), vid = await core.ensure(p);
    await game.start(p, vid, s, ({ code, ms }) => { core.addTime(id, ms); send('exit', { id, name: p.name, code, ms }); if (win && !win.isDestroyed() && !game.running.size) win.restore(); }); core.markPlayed(id); if (!test && game.running.size === 1) win.minimize();
  },
  openStart: id => shell.openPath(path.join(core.game(id), 'logs', 'start.log')),
  win: a => { if (a === 'min') win.minimize(); else if (a === 'max') win.isMaximized() ? win.unmaximize() : win.maximize(); else if (a === 'close') win.close(); }
};
app.whenReady().then(() => {
  const data = app.getPath('userData'); Menu.setApplicationMenu(null);
  const icon = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, 'ui', 'icon.png')).toString('base64');
  core = new Core({ data: path.join(data, 'daten'), mcDir: test ? path.join(test, '.minecraft') : path.join(app.getPath('appData'), '.minecraft'), modJar: res('06lt4-client.jar'), icon, fetch: test && global.LT4_FETCH || ((u, o) => fetch(u, o)), secret: secret(data), emit: send });
  auth = new Auth({ fetch: core.fetch, store: vault(data), clientId: () => core.cfg.clientId }); game = new Launcher(core, global.LT4_GAME);
  session.defaultSession.setPermissionRequestHandler((w, p, cb) => cb(false));
  win = new BrowserWindow({ width: 1240, height: 780, minWidth: 980, minHeight: 640, frame: false, backgroundColor: '#0C0B10', show: false, icon: path.join(__dirname, 'ui', 'icon.png'), webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); win.webContents.on('will-navigate', e => e.preventDefault());
  win.once('ready-to-show', () => win.show()); win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  ipcMain.handle('call', async (e, m, args) => {
    if (e.senderFrame !== win.webContents.mainFrame || !Object.hasOwn(api, m)) return { error: 'Unbekannt' };
    try { return { ok: await api[m](...args) }; } catch (x) { console.error(m, x); return { error: x.message || 'Unbekannter Fehler', code: x.code, url: x.url }; }
  });
});
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
