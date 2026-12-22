package de.lt06.client;

import java.awt.Shape;
import java.awt.geom.*;
import java.util.*;

/** Das Fenster, das die rechte Umschalttaste öffnet. */
final class Menu {
    static final int W = 900, H = 560, SX = 200, CX = SX + 28, CW = W - CX - 28, TOP = 104, VIEW = H - TOP - 20;
    static boolean dirty = true;
    private static String tab = "all", query = ""; private static Feature detail; private static Feature.Opt capture; private static boolean search;
    private static double scroll, sTarget, max; private static String hover = ""; private static boolean resetAsk;

    private static final class Hit { String id; double x, y, w, h; boolean clip; Runnable run; java.util.function.DoubleConsumer drag; }
    private static List<Hit> hits = new ArrayList<>(), next; private static Hit active;
    private static final String[][] TABS = {{"all", "all", "Alle Funktionen", "Alles auf einen Blick"}, {"hud", "hud", "Anzeigen", "Was du im Spiel auf dem Bildschirm siehst"},
        {"game", "game", "Spiel", "Zoom, Sprint und Komfort"}, {"gfx", "gfx", "Grafik", "Farben und Effekte"}, {"set", "set", "Einstellungen", "Menü, HUD und Tasten"}};

    static void opened() { search = false; query = ""; capture = null; resetAsk = false; dirty = true; }
    private static Hit hit(String id, double x, double y, double w, double h, boolean clip, Runnable r) {
        Hit t = new Hit(); t.id = id; t.x = x; t.y = y; t.w = w; t.h = h; t.clip = clip; t.run = r; next.add(t); return t;
    }
    private static Hit at(double x, double y) {
        for (int i = hits.size() - 1; i >= 0; i--) { Hit t = hits.get(i); if (x >= t.x && y >= t.y && x < t.x + t.w && y < t.y + t.h && (!t.clip || y >= TOP - 6 && y < TOP + VIEW)) return t; }
        return null;
    }
    private static boolean hov(String id) { return id.equals(hover); }

    // ---- Eingaben ----
    static void move() {
        double x = Overlay.menuX(), y = Overlay.menuY();
        if (active != null && active.drag != null) { active.drag.accept(x); dirty = true; return; }
        Hit t = at(x, y); String n = t == null ? "" : t.id; if (!n.equals(hover)) { hover = n; dirty = true; }
    }
    static void click(boolean down) {
        dirty = true;
        if (!down) { active = null; return; }
        double x = Overlay.menuX(), y = Overlay.menuY();
        if (x < 0 || y < 0 || x > W || y > H) { Overlay.close(); return; }
        Hit t = at(x, y); if (t == null || !t.id.equals("search")) search = false;
        if (t == null || !t.id.equals("reset")) resetAsk = false;
        if (capture != null) { capture = null; if (t != null && t.id.startsWith("key.")) return; }
        if (t == null) return;
        active = t; if (t.drag != null) t.drag.accept(x); else if (t.run != null) t.run.run();
    }
    static void scroll(double d) { sTarget = Math.max(0, Math.min(max, sTarget - d * 60)); dirty = true; }
    static void type(int cp) { if (search && query.length() < 24 && cp >= 32) { query += new String(Character.toChars(cp)); sTarget = scroll = 0; detail = null; dirty = true; } }
    /** true, wenn das Loslassen dieser Taste ebenfalls geschluckt werden soll */
    static boolean key(int k, boolean rep) {
        dirty = true;
        if (Overlay.edit) { if (!rep && (k == 256 || k == (int) Feature.SET.o("key"))) Overlay.edit = false; return true; }
        if (capture != null) { if (!rep) { if (k == 261 && capture.f != Feature.SET) capture.set(-1); else if (k != 256) capture.set(k); capture = null; } return true; }
        if (search) {
            if (k == 259 && !query.isEmpty()) query = query.substring(0, query.offsetByCodePoints(query.length(), -1));
            else if (k == 256 && !rep) { if (query.isEmpty()) search = false; else query = ""; } else if (k == 257) search = false;
            return true;
        }
        if (rep) return true;
        if (k == (int) Feature.SET.o("key")) Overlay.close(); else if (k == 256) { if (detail != null) { detail = null; scroll = sTarget = 0; } else Overlay.close(); }
        return true;
    }

    // ---- Zeichnen ----
    static void paint(Draw d) {
        next = new ArrayList<>(); int ac = Feature.accent(), acc = 0xFF000000 | ac, light = Draw.mix(acc, 0xFFFFFFFF, .35);
        d.rect(0, 0, W, H, 18, Draw.BG);
        Shape full = d.g.getClip(); d.g.setClip(new RoundRectangle2D.Double(0, 0, W, H, 36, 36));
        d.glow(W - 60, -40, 420, ac, .16);
        d.rect(0, 0, SX, H, 0, Draw.SIDE); d.glow(30, 20, 240, ac, .22); d.rect(SX, 0, 1, H, 0, Draw.LINE); d.g.setClip(full);
        d.border(0, 0, W, H, 18, Draw.a(0xFFFFFF, .1));
        // Logo
        d.logo(20, 20, 44, ac);
        d.text("06lt4", 74, 42, 'h', 20, Draw.TEXT); d.text("CLIENT", 75, 57, 's', 9.5f, light);
        // Navigation
        double y = 92;
        for (String[] t : TABS) {
            boolean on = tab.equals(t[0]); String id = "tab." + t[0]; if (t[0].equals("set")) { d.rect(20, y + 4, SX - 40, 1, 0, Draw.LINE); y += 14; }
            if (on) { d.rect(12, y, SX - 24, 40, 10, Draw.a(ac, .2)); d.rect(12, y + 11, 3, 18, 1.5, acc); } else if (hov(id)) d.rect(12, y, SX - 24, 40, 10, Draw.a(0xFFFFFF, .05));
            d.icon(t[1], 26, y + 11, 18, on ? light : Draw.MUTED); d.text(t[2], 54, y + 25, 's', 13, on ? Draw.TEXT : Draw.MUTED);
            hit(id, 12, y, SX - 24, 40, false, () -> { tab = t[0]; detail = null; query = ""; scroll = sTarget = 0; }); y += 44;
        }
        boolean he = hov("edit"); d.grad(16, H - 84, SX - 32, 40, 11, he ? Draw.mix(acc, 0xFFFFFFFF, .12) : acc, Draw.mix(acc, 0xFF000000, he ? .15 : .28));
        double tw = Draw.width("HUD verschieben", 's', 13); double bx = (SX - tw - 24) / 2; d.icon("move", bx, H - 72, 16, 0xFFFFFFFF); d.text("HUD verschieben", bx + 24, H - 59.5, 's', 13, 0xFFFFFFFF);
        hit("edit", 16, H - 84, SX - 32, 40, false, () -> { Overlay.edit = true; });
        d.center("Minecraft " + Cfg.mc, SX / 2d, H - 20, 't', 11, Draw.MUTED);

        // Kopfzeile
        String[] cur = TABS[0]; for (String[] t : TABS) if (t[0].equals(tab)) cur = t;
        if (detail != null) {
            Feature f = detail; boolean hb = hov("back"); d.rect(CX, 34, 38, 38, 11, hb ? Draw.CARD2 : Draw.CARD); d.border(CX, 34, 38, 38, 11, Draw.LINE); d.icon("back", CX + 10, 44, 18, Draw.TEXT);
            hit("back", CX, 34, 38, 38, false, () -> { detail = null; scroll = sTarget = 0; });
            d.text(f.name, CX + 54, 53, 'h', 22, Draw.TEXT); d.text(f.desc, CX + 54, 73, 't', 12.5f, Draw.MUTED);
            anim(f); d.toggle(CX + CW - 38, 42, f.anim, ac); hit("dt", CX + CW - 44, 36, 50, 34, false, f::toggle);
        } else {
            d.text(cur[2], CX, 54, 'h', 24, Draw.TEXT); d.text(cur[3], CX, 75, 't', 12.5f, Draw.MUTED);
            if (!tab.equals("set")) {
                double sx = CX + CW - 200; d.rect(sx, 36, 200, 38, 11, Draw.CARD); d.border(sx, 36, 200, 38, 11, search ? acc : hov("search") ? Draw.mix(Draw.LINE, acc, .5) : Draw.LINE);
                d.icon("search", sx + 12, 47, 16, search ? light : Draw.MUTED);
                d.fit(query.isEmpty() && !search ? "Suchen" : query + (search ? "|" : ""), sx + 38, 59.5, 150, 't', 13, query.isEmpty() && !search ? Draw.MUTED : Draw.TEXT);
                hit("search", sx, 36, 200, 38, false, () -> search = true);
            }
        }
        // Inhalt
        if (Math.abs(sTarget - scroll) > .5) { scroll += (sTarget - scroll) * .35; dirty = true; } else scroll = sTarget;
        AffineTransform at = d.g.getTransform(); d.g.clip(new Rectangle2D.Double(CX - 8, TOP - 4, CW + 16, VIEW + 4));
        double end;
        if (detail != null) end = opts(d, detail, TOP, ac); else if (tab.equals("set")) end = settings(d, ac); else end = cards(d, ac, light);
        d.g.setTransform(at); d.g.setClip(full);
        max = Math.max(0, end - TOP - VIEW + 4); if (sTarget > max) { sTarget = max; dirty = true; }
        if (max > 0) { double bh = VIEW * VIEW / (VIEW + max); d.rect(W - 14, TOP + (VIEW - bh) * (scroll / max), 4, bh, 2, Draw.a(0xFFFFFF, .18)); }
        hits = next;
    }
    private static void anim(Feature f) { float t = f.on ? 1 : 0; if (Math.abs(t - f.anim) > .02f) { f.anim += (t - f.anim) * .35f; dirty = true; } else f.anim = t; }

    private static double cards(Draw d, int ac, int light) {
        double cw = (CW - 14) / 2d, ch = 74; int i = 0; String q = query.toLowerCase(Locale.GERMANY).trim();
        for (Feature f : Feature.ALL) {
            if (f == Feature.SET || q.isEmpty() && !tab.equals("all") && !tab.equals(f.cat) || !q.isEmpty() && !(f.name + " " + f.desc).toLowerCase(Locale.GERMANY).contains(q)) continue;
            double x = CX + i % 2 * (cw + 14), y = TOP + i / 2 * (ch + 12) - scroll; i++; anim(f);
            boolean opt = f.opts.length > 0; String id = "card." + f.id, ti = "tog." + f.id; boolean h = hov(id) || hov(ti);
            d.rect(x, y, cw, ch, 14, h ? Draw.CARD2 : Draw.CARD); d.border(x, y, cw, ch, 14, Draw.mix(Draw.LINE, 0xFF000000 | ac, f.anim * .55));
            d.rect(x + 14, y + 17, 40, 40, 11, Draw.mix(0xFF221E2E, 0xFF000000 | ac, f.anim * .3)); d.icon(f.icon, x + 24, y + 27, 20, Draw.mix(Draw.MUTED, light, f.anim));
            d.text(f.name, x + 66, y + 33, 's', 14, Draw.TEXT); wrap(d, f.desc, x + 66, y + 50, cw - 66 - 62, 11);
            d.toggle(x + cw - 52, y + (opt ? 14 : 26), f.anim, ac);
            if (opt) { boolean ho = hov(id); double ow = Draw.width("Optionen", 's', 10.5f); d.text("Optionen", x + cw - 14 - ow, y + 58, 's', 10.5f, ho ? light : Draw.MUTED); }
            hit(id, x, y, cw, ch, true, opt ? () -> { detail = f; scroll = sTarget = 0; } : f::toggle); hit(ti, x + cw - 60, y + (opt ? 6 : 16), 56, 38, true, f::toggle);
        }
        if (i == 0) { d.center("Nichts gefunden", CX + CW / 2d, TOP + 130, 'h', 18, Draw.TEXT); d.center("Versuch ein anderes Wort, zum Beispiel „Zoom“.", CX + CW / 2d, TOP + 154, 't', 13, Draw.MUTED); }
        return TOP + (i + 1) / 2 * (ch + 12) - 12;
    }
    private static void wrap(Draw d, String s, double x, double y, double w, float size) {
        String a = "", b = ""; for (String p : s.split(" ")) { if (b.isEmpty() && Draw.width(a + " " + p, 't', size) <= w) a = a.isEmpty() ? p : a + " " + p; else b = b.isEmpty() ? p : b + " " + p; }
        d.text(a, x, y, 't', size, Draw.MUTED); if (!b.isEmpty()) d.fit(b, x, y + 13.5, w, 't', size, Draw.MUTED);
    }
    private static double settings(Draw d, int ac) {
        double y = opts(d, Feature.SET, TOP, ac); boolean h = hov("reset"); double yy = y + 12 - scroll; String t = resetAsk ? "Wirklich? Noch einmal klicken" : "Alles zurücksetzen"; double w = Draw.width(t, 's', 13) + 58;
        d.rect(CX, yy, w, 40, 11, resetAsk ? 0xFF5B1F2B : h ? Draw.CARD2 : Draw.CARD); d.border(CX, yy, w, 40, 11, resetAsk ? 0xFFEF4444 : Draw.LINE);
        d.icon("reset", CX + 16, yy + 12, 16, Draw.TEXT); d.text(t, CX + 40, yy + 24.5, 's', 13, Draw.TEXT);
        hit("reset", CX, yy, w, 40, true, () -> {
            if (!resetAsk) { resetAsk = true; return; } resetAsk = false;
            for (Feature f : Feature.ALL) f.reset(); for (Hud.El e : Hud.ELS) { Cfg.set(e.f.id + ".x", e.dx); Cfg.set(e.f.id + ".y", e.dy); Cfg.set(e.f.id + ".scale", 1.0); }
        });
        return y + 64;
    }
    private static double opts(Draw d, Feature f, double y0, int ac) {
        double y = y0; int acc = 0xFF000000 | ac;
        for (Feature.Opt o : f.opts) {
            double yy = y - scroll, h = 58, r = CX + CW - 18;
            d.rect(CX, yy, CW, h, 14, Draw.CARD); d.border(CX, yy, CW, h, 14, Draw.LINE); d.text(o.name, CX + 18, yy + 34, 's', 13.5f, Draw.TEXT); String id = f.id + "." + o.id;
            if (o.type == Feature.BOOL) { d.toggle(r - 38, yy + 18, o.v > .5 ? 1 : 0, ac); hit("b." + id, CX, yy, CW, h, true, () -> o.set(o.v > .5 ? 0 : 1)); }
            else if (o.type == Feature.RANGE) {
                double bw = 230, bx = r - 64 - bw, t = (o.v - o.min) / (o.max - o.min); d.rect(bx, yy + 27, bw, 5, 2.5, Draw.OFF); d.rect(bx, yy + 27, bw * t, 5, 2.5, acc);
                d.g.setPaint(java.awt.Color.WHITE); d.g.fill(new Ellipse2D.Double(bx + bw * t - 8, yy + 21.5, 16, 16)); String v = o.text(); d.text(v, r - Draw.width(v, 's', 13), yy + 34, 's', 13, Draw.TEXT);
                Hit k = hit("r." + id, bx - 10, yy + 8, bw + 20, 42, true, null); k.drag = mx -> o.set(o.min + Math.max(0, Math.min(1, (mx - bx) / bw)) * (o.max - o.min));
            } else if (o.type == Feature.KEY) {
                boolean c = capture == o; String v = c ? "Taste drücken" : o.text(); double w = Math.max(90, Draw.width(v, 's', 13) + 32);
                d.rect(r - w, yy + 12, w, 34, 10, c ? Draw.a(ac, .3) : hov("key." + id) ? Draw.OFF : Draw.CARD2); d.border(r - w, yy + 12, w, 34, 10, c ? acc : Draw.LINE); d.center(v, r - w / 2, yy + 33.5, 's', 13, Draw.TEXT);
                hit("key." + id, r - w, yy + 12, w, 34, true, () -> capture = o);
            } else {
                double x = r - o.names.length * 36 + 6;
                for (int i = 0; i < o.names.length; i++) { int n = i; double cx = x + i * 36; d.rect(cx, yy + 14, 30, 30, 9, 0xFF000000 | Feature.ACCENTS[i]); if ((int) o.v == i) { d.border(cx - 3, yy + 11, 36, 36, 11, 0xFFFFFFFF); d.icon("check", cx + 7, yy + 21, 16, 0xFFFFFFFF); }
                    hit("c." + id + i, cx, yy + 14, 30, 30, true, () -> o.set(n)); }
            }
            y += h + 10;
        }
        return y;
    }
}
