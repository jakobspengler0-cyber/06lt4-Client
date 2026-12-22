// Anmeldung mit Microsoft (Gerätecode) -> Xbox -> Minecraft. Der Client sieht das Passwort nie.
const { err } = require('./util');
const MS = 'https://login.microsoftonline.com/consumers/oauth2/v2.0', SCOPE = 'XboxLive.signin offline_access', MC = 'https://api.minecraftservices.com';
const GUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const XERR = { 2148916233: 'Dieses Microsoft-Konto hat noch kein Xbox-Profil. Leg eins auf xbox.com an und versuch es noch einmal.', 2148916235: 'Xbox Live gibt es in deinem Land leider nicht.', 2148916236: 'Xbox verlangt eine Altersbestätigung für dieses Konto. Melde dich dafür auf xbox.com an.', 2148916237: 'Xbox verlangt eine Altersbestätigung für dieses Konto. Melde dich dafür auf xbox.com an.', 2148916238: 'Dieses Konto gehört zu einer Microsoft-Familie. Ein Erwachsener muss es dort zuerst freigeben.' };
class Auth {
  /** o: { fetch, store:{get,set}, clientId():string, sleep } – store speichert verschlüsselt */
  constructor(o) { Object.assign(this, { sleep: t => new Promise(r => setTimeout(r, t)) }, o); this.tokens = new Map(); this.data = Object.assign({ active: null, list: [] }, this.store.get()); }
  save() { this.store.set(this.data); }
  accounts() { return { active: this.data.active, list: this.data.list.map(({ id, name, skin, slim }) => ({ id, name, skin, slim })) }; }
  current() { return this.data.list.find(a => a.id === this.data.active) || null; }
  select(id) { if (!this.data.list.some(a => a.id === id)) throw err('Konto nicht gefunden'); this.data.active = id; this.save(); }
  remove(id) { this.data.list = this.data.list.filter(a => a.id !== id); this.tokens.delete(id); if (this.data.active === id) this.data.active = this.data.list[0]?.id || null; this.save(); }
  id() { const c = this.clientId(); if (!GUID.test(c || '')) throw err('Für die Anmeldung fehlt noch deine Microsoft-App-ID.', 'appid'); return c; }
  async call(url, o = {}) {
    let r; try { r = await this.fetch(url, { ...o, signal: AbortSignal.timeout(30000) }); } catch { throw err('Keine Verbindung zu ' + new URL(url).hostname + '. Bist du online?', 'net'); }
    let j = {}; try { j = await r.json(); } catch { } return { s: r.status, ok: r.ok, j };
  }
  form(url, f) { return this.call(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(f).toString() }); }
  post(url, b) { return this.call(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(b) }); }
  /** show({code,url}) zeigt den Code an. cancel() bricht ab. */
  async login(show) {
    const client_id = this.id(), run = this.run = {}, d = await this.form(MS + '/devicecode', { client_id, scope: SCOPE });
    if (!d.ok) throw this.ms(d.j);
    let wait = Math.max(1, d.j.interval || 5), end = Date.now() + (d.j.expires_in || 900) * 1000; show({ code: d.j.user_code, url: d.j.verification_uri });
    while (Date.now() < end) {
      await this.sleep(wait * 1000); if (this.run !== run) throw err('Abgebrochen', 'cancel');
      const t = await this.form(MS + '/token', { grant_type: 'urn:ietf:params:oauth:grant-type:device_code', client_id, device_code: d.j.device_code });
      if (this.run !== run) throw err('Abgebrochen', 'cancel');
      if (t.ok) { const a = await this.minecraft(t.j); this.data.list = [...this.data.list.filter(x => x.id !== a.id), a]; this.data.active = a.id; this.save(); return a; }
      if (t.j.error === 'slow_down') wait += 5; else if (t.j.error !== 'authorization_pending') throw this.ms(t.j);
    }
    throw err('Der Code ist abgelaufen. Starte die Anmeldung noch einmal.');
  }
  cancel() { this.run = null; }
  ms(j) {
    const e = j.error, d = String(j.error_description || '');
    if (e === 'authorization_declined' || e === 'access_denied') return err('Die Anmeldung wurde abgelehnt.'); if (e === 'expired_token') return err('Der Code ist abgelaufen. Starte die Anmeldung noch einmal.');
    if (/AADSTS7000218/.test(d)) return err('In deiner Microsoft-App fehlt „Öffentliche Clientflows zulassen: Ja“.', 'appid');
    if (e === 'unauthorized_client' || e === 'invalid_client' || /AADSTS(700016|90002|50059|7000)/.test(d)) return err('Microsoft kennt diese App-ID nicht oder sie erlaubt keine privaten Konten.', 'appid');
    if (e === 'invalid_grant') return err('Die Anmeldung ist abgelaufen. Melde dich noch einmal an.', 'relogin'); return err('Microsoft meldet: ' + (e || 'unbekannter Fehler'));
  }
  async minecraft(t) {
    const x = await this.post('https://user.auth.xboxlive.com/user/authenticate', { Properties: { AuthMethod: 'RPS', SiteName: 'user.auth.xboxlive.com', RpsTicket: 'd=' + t.access_token }, RelyingParty: 'http://auth.xboxlive.com', TokenType: 'JWT' }); if (!x.ok) throw err('Xbox Live hat die Anmeldung abgelehnt (' + x.s + ').');
    const y = await this.post('https://xsts.auth.xboxlive.com/xsts/authorize', { Properties: { SandboxId: 'RETAIL', UserTokens: [x.j.Token] }, RelyingParty: 'rp://api.minecraftservices.com/', TokenType: 'JWT' }); if (!y.ok) throw err(XERR[y.j.XErr] || 'Xbox Live hat die Anmeldung abgelehnt (' + (y.j.XErr || y.s) + ').');
    const m = await this.post(MC + '/authentication/login_with_xbox', { identityToken: `XBL3.0 x=${y.j.DisplayClaims.xui[0].uhs};${y.j.Token}` });
    if (m.s === 403) throw err('Mojang hat deine App-ID noch nicht freigegeben. Bis dahin geht der Start nur über den Minecraft Launcher.', 'appid'); if (m.s === 429) throw err('Zu viele Versuche. Warte ein paar Minuten.'); if (!m.ok) throw err('Minecraft hat die Anmeldung abgelehnt (' + m.s + ').');
    const p = await this.profile(m.j.access_token); this.tokens.set(p.id, { token: m.j.access_token, until: Date.now() + (m.j.expires_in || 86400) * 1000 }); return { ...p, refresh: t.refresh_token };
  }
  async profile(token) {
    const p = await this.call(MC + '/minecraft/profile', { headers: { Authorization: 'Bearer ' + token } }); if (p.s === 404) throw err('Dieses Konto besitzt Minecraft Java nicht oder hat noch keinen Spielernamen.'); if (!p.ok || !p.j.id) throw err('Das Minecraft-Profil konnte nicht geladen werden (' + p.s + ').'); return this.shape(p.j);
  }
  shape(j) { const s = (j.skins || []).find(x => x.state === 'ACTIVE'); return { id: j.id, name: j.name, skin: s ? s.url.replace(/^http:/, 'https:') : '', slim: s?.variant === 'SLIM' }; }
  /** Gültiger Spiel-Zugang für das aktive Konto, bei Bedarf erneuert. */
  /** Mehrere Starts gleichzeitig teilen sich eine Erneuerung, sonst macht der zweite den ersten ungültig. */
  session(id) { const k = id || this.data.active || ''; this.busy ??= new Map(); if (!this.busy.has(k)) this.busy.set(k, this.renew(id).finally(() => this.busy.delete(k))); return this.busy.get(k); }
  async renew(id) {
    const a = id ? this.data.list.find(x => x.id === id) : this.current(); if (!a) throw err(id ? 'Das Konto dieses Profils ist nicht mehr angemeldet. Melde es wieder an oder wähl ein anderes.' : 'Melde dich zuerst an.', 'login'); const c = this.tokens.get(a.id); if (c && c.until - Date.now() > 6e5) return { id: a.id, name: a.name, token: c.token };
    const t = await this.form(MS + '/token', { grant_type: 'refresh_token', client_id: this.id(), refresh_token: a.refresh, scope: SCOPE }); if (!t.ok) throw this.ms(t.j);
    a.refresh = t.j.refresh_token || a.refresh; this.save(); const n = await this.minecraft(t.j); if (n.id !== a.id) throw err('Das Konto passt nicht mehr. Melde dich noch einmal an.', 'relogin');
    Object.assign(a, n, { refresh: n.refresh || a.refresh }); this.save(); return { id: a.id, name: a.name, token: this.tokens.get(a.id).token };
  }
  async setSkin(png, slim) {
    if (png.length > 1 << 20 || png.readUInt32BE(0) !== 0x89504e47 || png.readUInt32BE(16) !== 64 || ![32, 64].includes(png.readUInt32BE(20))) throw err('Ein Skin muss ein PNG mit 64×64 Pixeln sein.');
    const s = await this.session(), f = new FormData(); f.set('variant', slim ? 'slim' : 'classic'); f.set('file', new Blob([png], { type: 'image/png' }), 'skin.png');
    const r = await this.call(MC + '/minecraft/profile/skins', { method: 'POST', headers: { Authorization: 'Bearer ' + s.token }, body: f }); if (!r.ok) throw err('Der Skin wurde nicht angenommen (' + r.s + ').');
    Object.assign(this.current(), r.j.id ? this.shape(r.j) : await this.profile(s.token)); this.save();
  }
}
module.exports = { Auth, GUID };
