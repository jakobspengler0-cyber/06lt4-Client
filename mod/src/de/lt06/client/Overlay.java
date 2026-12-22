package de.lt06.client;

import static org.lwjgl.glfw.GLFW.*;
import java.awt.image.BufferedImage;

/** Wird einmal pro Bild aufgerufen. */
public final class Overlay {
    private static long win; private static boolean dead, open, closing; static boolean edit;
    private static double vis; private static long last = System.nanoTime();
    private static final Gl.Tex MENU = new Gl.Tex(), HINT = new Gl.Tex(); private static BufferedImage img; private static String hintSig = "";
    static int W, H, ww, wh; static double scale; private static long painted;
    private static Hud.El drag; private static double ox, oy; private static boolean snapX, snapY;

    static boolean open() { return open; }

    public static void frame(long w) {
        if (dead) return;
        try {
            if (glfwGetCurrentContext() == 0 || org.lwjgl.opengl.GL.getCapabilities() == null) return;
            if (win == 0) win = w; if (w != win) return;
            Draw.load(); Input.install(w); if (!Input.installed) return;
            if (Cfg.file == null) return;
            draw(w);
        } catch (Throwable t) { fail(t); }
    }
    static void fail(Throwable t) {
        dead = true; System.err.println("[06lt4 Client] Fehler, der Client schaltet sich für diese Sitzung ab:"); t.printStackTrace();
        try { if (open) { open = false; Input.release(win); } Tweaks.restoreAll(); } catch (Throwable ignored) { }
    }

    private static void draw(long w) {
        long n = System.nanoTime(); double dt = Math.min(.1, (n - last) / 1e9); last = n;
        Hud.count(); Tweaks.tick(w, dt); Cfg.tick(false);
        int[] a = new int[1], b = new int[1]; glfwGetFramebufferSize(w, a, b); W = a[0]; H = b[0]; glfwGetWindowSize(w, a, b); ww = a[0]; wh = b[0];
        if (W <= 0 || H <= 0) return;
        vis += ((open && !closing ? 1 : 0) - vis) * Math.min(1, dt * 18); if (vis < .01) vis = 0; if (vis > .99) vis = 1;
        boolean world = Game.inWorld(), play = Game.screen() == null;
        boolean hud = edit && open || world && !Game.hudHidden() && (play || !Feature.SET.b("hide") || Game.chatOpen());
        boolean blur = Feature.BLUR.on && world && play && !open, color = Feature.COLOR.on && world;
        if (!blur) Gl.blurOff();
        if (!hud && !blur && !color && vis == 0) return;
        Gl.begin(W, H);
        try {
            if (blur) Gl.blur(Math.pow(Feature.BLUR.o("s") / 100, dt * 60));
            if (color) Gl.adjust(Feature.COLOR.o("sat") / 100, Feature.COLOR.o("con") / 100, Feature.COLOR.o("bri") / 100);
            if (vis > 0) Gl.solid(0, 0, W, H, 0x07060B, (edit ? .45 : .62) * vis);
            if (hud) Hud.draw(W, H, edit && open);
            if (vis > 0) { if (edit) editor(); else menu(); }
        } finally { Gl.end(); }
    }
    private static void menu() {
        double fit = Math.min(W * .96 / Menu.W, H * .94 / Menu.H);
        scale = Math.round(Math.min(fit, H / 1080d * 1.3 * Feature.SET.o("menu") / 100) * 100) / 100d; if (scale < .3) scale = .3;
        int pw = (int) Math.ceil(Menu.W * scale), ph = (int) Math.ceil(Menu.H * scale);
        if (img == null || img.getWidth() != pw || img.getHeight() != ph) { img = new BufferedImage(pw, ph, BufferedImage.TYPE_INT_ARGB_PRE); Menu.dirty = true; }
        if (Menu.dirty && System.nanoTime() - painted > 15000000L) {
            painted = System.nanoTime(); Menu.dirty = false; Draw d = new Draw(img, scale); Menu.paint(d); d.done(); MENU.upload(img);
        }
        Gl.tex(MENU, Math.round((W - pw) / 2d), Math.round((H - ph) / 2d + (1 - vis) * 24 * scale), pw, ph, vis);
    }
    private static void editor() {
        int ac = Feature.accent(); double px = px(), py = py();
        if (snapX) Gl.solid(W / 2 - 1, 0, 2, H, ac, .8); if (snapY) Gl.solid(0, H / 2 - 1, W, 2, ac, .8);
        for (Hud.El e : Hud.ELS) if (e.w > 0) {
            boolean h = e == drag || drag == null && in(e, px, py); double q = h ? 1 : .35;
            Gl.solid(e.x - 3, e.y - 3, e.tex.w + 6, 1, ac, q); Gl.solid(e.x - 3, e.y + e.tex.h + 2, e.tex.w + 6, 1, ac, q);
            Gl.solid(e.x - 3, e.y - 3, 1, e.tex.h + 6, ac, q); Gl.solid(e.x + e.tex.w + 2, e.y - 3, 1, e.tex.h + 6, ac, q);
        }
        String t = "Ziehen: verschieben   ·   Mausrad: Größe   ·   Rechtsklick: zurücksetzen   ·   Esc: fertig"; double s = Math.min(H / 1080d * 1.3, W / 640d); String sig = ac + "|" + s;
        if (!sig.equals(hintSig)) {
            hintSig = sig; double tw = Draw.width(t, 's', 13); BufferedImage i = new BufferedImage((int) Math.ceil((tw + 40) * s), (int) Math.ceil(40 * s), BufferedImage.TYPE_INT_ARGB_PRE);
            Draw d = new Draw(i, s); d.rect(0, 0, tw + 40, 40, 12, Draw.BG); d.border(0, 0, tw + 40, 40, 12, Draw.LINE); d.text(t, 20, 25, 's', 13, Draw.TEXT); d.done(); HINT.upload(i);
        }
        Gl.tex(HINT, Math.round((W - HINT.w) / 2d), Math.round(H * .22), HINT.w, HINT.h, vis);
    }
    private static boolean in(Hud.El e, double x, double y) { return e.w > 0 && x >= e.x && y >= e.y && x < e.x + e.tex.w && y < e.y + e.tex.h; }
    static double px() { return ww == 0 ? 0 : Input.mx * W / ww; }
    static double py() { return wh == 0 ? 0 : Input.my * H / wh; }
    static double menuX() { return (px() - Math.round((W - Menu.W * scale) / 2)) / scale; }
    static double menuY() { return (py() - Math.round((H - Menu.H * scale) / 2)) / scale; }

    static void show(long w) { closing = false; open = true; edit = false; Menu.opened(); Input.capture(w); }
    static void close() { if (!open) return; open = false; drag = null; snapX = snapY = false; edit = false; Input.release(win); Cfg.tick(true); }
    static void move() {
        if (!edit) { Menu.move(); return; }
        if (drag == null) return;
        double x = px() - ox, y = py() - oy, t = 7 * H / 1080d;
        snapX = Math.abs(x + drag.tex.w / 2d - W / 2d) < t; if (snapX) x = (W - drag.tex.w) / 2d;
        snapY = Math.abs(y + drag.tex.h / 2d - H / 2d) < t; if (snapY) y = (H - drag.tex.h) / 2d;
        Hud.place(drag, x, y, W, H);
    }
    static void button(int b, boolean down) {
        if (!edit) { if (b == 0) Menu.click(down); return; }
        if (!down) { drag = null; snapX = snapY = false; return; }
        for (int i = Hud.ELS.length - 1; i >= 0; i--) if (in(Hud.ELS[i], px(), py())) {
            Hud.El e = Hud.ELS[i];
            if (b == 1) { Cfg.set(e.f.id + ".x", e.dx); Cfg.set(e.f.id + ".y", e.dy); Cfg.set(e.f.id + ".scale", 1.0); }
            else if (b == 0) { drag = e; ox = px() - e.x; oy = py() - e.y; }
            return;
        }
    }
    static void scroll(double dy) {
        if (!edit) { Menu.scroll(dy); return; }
        for (int i = Hud.ELS.length - 1; i >= 0; i--) if (in(Hud.ELS[i], px(), py())) { Cfg.set(Hud.ELS[i].f.id + ".scale", Math.round(Math.max(.5, Math.min(3, Hud.ELS[i].sc() + dy * .1)) * 10) / 10d); return; }
    }
}
