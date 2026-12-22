package de.lt06.client;

import java.awt.image.BufferedImage;
import java.text.SimpleDateFormat;
import java.util.*;

/** Anzeigen im Spiel. Jede hat ein eigenes kleines Bild, das nur neu gemalt wird, wenn sich der Inhalt ändert. */
final class Hud {
    static final class El {
        final Feature f; final double dx, dy; final Gl.Tex tex = new Gl.Tex(); String sig = ""; double x, y, w, h;
        El(Feature f, double dx, double dy) { this.f = f; this.dx = dx; this.dy = dy; }
        double fx() { return Math.max(0, Math.min(1, Cfg.num(f.id + ".x", dx))); }
        double fy() { return Math.max(0, Math.min(1, Cfg.num(f.id + ".y", dy))); }
        double sc() { return Math.max(.5, Math.min(3, Cfg.num(f.id + ".scale", 1))); }
    }
    static final El[] ELS = {new El(Feature.COORDS, 0, 0), new El(Feature.FPS, 0, .038), new El(Feature.PING, 0, .076), new El(Feature.SERVER, 0, .114),
        new El(Feature.KEYS, 0, .5), new El(Feature.CPS, 0, .61), new El(Feature.CLOCK, 1, .9), new El(Feature.TIME, 1, .938), new El(Feature.RAM, 1, .976)};
    static final long START = System.currentTimeMillis();
    static int fps; private static int frames; private static long fpsAt; private static final Map<String, String[]> SLOW = new HashMap<>(); private static long slowAt;

    static void count() { frames++; long n = System.nanoTime(); if (n - fpsAt >= 500000000L) { fps = (int) Math.round(frames * 1e9 / (n - fpsAt)); frames = 0; fpsAt = n; } }

    private static String[] value(Feature f, boolean demo) {
        if (f == Feature.FPS) return new String[]{"FPS", "" + fps};
        if (f == Feature.CPS) return new String[]{"CPS", Input.cps(Input.left) + " | " + Input.cps(Input.right)};
        String[] v = SLOW.get(f.id + demo); if (v != null) return v;
        if (f == Feature.COORDS) {
            double[] p = Game.pos(); if (p == null) { if (!demo) return null; p = new double[]{128, 64, -256, 180}; }
            String d = ""; if (f.b("dir") && !Double.isNaN(p[3])) d = "  " + new String[]{"S", "SW", "W", "NW", "N", "NO", "O", "SO"}[(int) Math.floor(((p[3] % 360 + 360) % 360 + 22.5) / 45) % 8];
            v = new String[]{"XYZ", (int) Math.floor(p[0]) + "  " + (int) Math.floor(p[1]) + "  " + (int) Math.floor(p[2]) + d};
        } else if (f == Feature.PING) { int p = Game.ping(); if (p < 0 || Game.server() == null) { if (!demo) return null; p = 24; } v = new String[]{"PING", p + " ms"}; }
        else if (f == Feature.CLOCK) v = new String[]{"ZEIT", new SimpleDateFormat(f.b("sec") ? "HH:mm:ss" : "HH:mm").format(new Date())};
        else if (f == Feature.TIME) { long s = (System.currentTimeMillis() - START) / 1000; v = new String[]{"SPIELZEIT", String.format("%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60)}; }
        else if (f == Feature.RAM) { Runtime r = Runtime.getRuntime(); long u = r.totalMemory() - r.freeMemory(), m = r.maxMemory(); v = new String[]{"RAM", String.format(Locale.GERMANY, "%.1f / %.1f GB", u / 1073741824d, m / 1073741824d)}; }
        else if (f == Feature.SERVER) { String s = Game.server(); if (s == null) { if (!demo) return null; s = "mein-server.de"; } v = new String[]{"SERVER", s}; }
        SLOW.put(f.id + demo, v); return v;
    }

    private static boolean paint(El e, double s, boolean demo) {
        Feature f = e.f; int ac = Feature.accent(); double bg = Feature.SET.o("bg") / 100;
        String style = "|" + ac + "|" + bg + "|" + s;
        if (f == Feature.KEYS) {
            boolean m = f.b("mouse"), sp = f.b("space"); StringBuilder b = new StringBuilder("k" + m + sp + style);
            int[] ks = {87, 65, 83, 68, 32}; boolean[] d = new boolean[7];
            for (int i = 0; i < 5; i++) b.append(d[i] = Input.down(ks[i])); for (int i = 0; i < 2; i++) b.append(d[5 + i] = Input.buttons.contains(i));
            double k = 30, g = 4; e.w = 3 * k + 2 * g; e.h = 2 * k + g + (m ? 26 + g : 0) + (sp ? 16 + g : 0);
            if (b.toString().equals(e.sig)) return true; e.sig = b.toString();
            BufferedImage i = img(e, s); Draw r = new Draw(i, s);
            cap(r, k + g, 0, k, k, name(87), d[0], bg, ac); cap(r, 0, k + g, k, k, name(65), d[1], bg, ac); cap(r, k + g, k + g, k, k, name(83), d[2], bg, ac); cap(r, 2 * (k + g), k + g, k, k, name(68), d[3], bg, ac);
            double y = 2 * (k + g), hw = (e.w - g) / 2;
            if (m) { cap(r, 0, y, hw, 26, "LMB", d[5], bg, ac); cap(r, hw + g, y, hw, 26, "RMB", d[6], bg, ac); y += 26 + g; }
            if (sp) { cap(r, 0, y, e.w, 16, "", d[4], bg, ac); r.rect(e.w / 2 - 14, y + 7, 28, 2, 1, 0xFFFFFFFF); }
            r.done(); e.tex.upload(i); return true;
        }
        String[] v = value(f, demo); if (v == null) return false;
        String sig = v[0] + v[1] + style; if (sig.equals(e.sig)) return true; e.sig = sig;
        double a = Draw.width(v[0], 's', 9.5f), c = Draw.width(v[1], 's', 13f);
        e.w = Math.ceil(9 + a + 7 + c + 9); e.h = 24;
        BufferedImage i = img(e, s); Draw r = new Draw(i, s);
        r.rect(0, 0, e.w, e.h, 7, Draw.a(Draw.BG, bg));
        double t = 9, sh = bg < .3 ? .8 : 0;
        if (sh > 0) { r.text(v[0], t + 1, 17, 's', 9.5f, Draw.a(0, sh)); r.text(v[1], t + a + 8, 17.8, 's', 13f, Draw.a(0, sh)); }
        r.text(v[0], t, 16, 's', 9.5f, Draw.mix(0xFF000000 | ac, 0xFFFFFFFF, .3)); r.text(v[1], t + a + 7, 16.8, 's', 13f, Draw.TEXT);
        r.done(); e.tex.upload(i); return true;
    }
    private static final Map<Integer, String> NAMES = new HashMap<>();
    private static String name(int k) { return NAMES.computeIfAbsent(k, Input::keyName); }
    private static void cap(Draw r, double x, double y, double w, double h, String t, boolean on, double bg, int ac) {
        r.rect(x, y, w, h, 7, on ? Draw.a(ac, .95) : Draw.a(Draw.BG, Math.max(bg, .15))); if (!on) r.border(x, y, w, h, 7, Draw.a(0xFFFFFF, .08));
        if (!t.isEmpty()) r.center(t, x + w / 2, y + h / 2 + (h > 28 ? 4.6 : 3.6), 's', h > 28 ? 13 : 10, 0xFFFFFFFF);
    }
    private static BufferedImage img(El e, double s) { return new BufferedImage(Math.max(1, (int) Math.ceil(e.w * s)), Math.max(1, (int) Math.ceil(e.h * s)), BufferedImage.TYPE_INT_ARGB_PRE); }

    static double base(int h) { return Math.max(.8, h / 1080d * 1.25) * Feature.SET.o("hud") / 100; }
    static void draw(int W, int H, boolean edit) {
        long n = System.currentTimeMillis(); if (n - slowAt > 100) { slowAt = n; SLOW.clear(); }
        for (El e : ELS) {
            if (!e.f.on) { e.w = 0; continue; }
            double s = Math.round(base(H) * e.sc() * 100) / 100d;
            if (!paint(e, s, edit)) { e.w = 0; continue; }
            double w = e.tex.w, h = e.tex.h, m = 8 * base(H);
            e.x = Math.round(m + e.fx() * Math.max(0, W - 2 * m - w)); e.y = Math.round(m + e.fy() * Math.max(0, H - 2 * m - h));
            Gl.tex(e.tex, e.x, e.y, w, h, 1);
        }
    }
    static void place(El e, double x, double y, int W, int H) {
        double m = 8 * base(H), fw = W - 2 * m - e.tex.w, fh = H - 2 * m - e.tex.h;
        Cfg.set(e.f.id + ".x", fw <= 0 ? 0 : Math.max(0, Math.min(1, (x - m) / fw))); Cfg.set(e.f.id + ".y", fh <= 0 ? 0 : Math.max(0, Math.min(1, (y - m) / fh)));
    }
}
