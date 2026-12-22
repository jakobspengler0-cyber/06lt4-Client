package de.lt06.client;

import static org.lwjgl.glfw.GLFW.*;
import java.util.*;
import org.lwjgl.glfw.*;

/** Setzt sich vor die Eingaben von Minecraft. Ist das Menü offen, bekommt das Spiel nichts davon mit. */
final class Input {
    private static GLFWKeyCallback nKey; private static GLFWCharCallback nChar; private static GLFWCharModsCallback nCharMods;
    private static GLFWMouseButtonCallback nBtn; private static GLFWCursorPosCallback nPos; private static GLFWScrollCallback nScroll;
    static boolean installed; static final Map<Integer, Integer> keys = new HashMap<>(); static final Set<Integer> buttons = new HashSet<>();
    static final Deque<Long> left = new ArrayDeque<>(), right = new ArrayDeque<>();
    static double mx, my; private static int swallow = -1; private static boolean grabbed; private static double gx, gy;

    static void install(long w) {
        if (installed) return;
        GLFWKeyCallback k = glfwSetKeyCallback(w, null);
        if (k == null) return; // Minecraft ist noch nicht so weit
        nKey = k; glfwSetKeyCallback(w, Input::key);
        nChar = glfwSetCharCallback(w, (a, c) -> { if (Overlay.open()) Menu.type(c); else if (nChar != null) nChar.invoke(a, c); });
        nCharMods = glfwSetCharModsCallback(w, null);
        if (nCharMods != null) glfwSetCharModsCallback(w, (a, c, m) -> { if (!Overlay.open()) nCharMods.invoke(a, c, m); });
        nBtn = glfwSetMouseButtonCallback(w, Input::button);
        nPos = glfwSetCursorPosCallback(w, (a, x, y) -> { mx = x; my = y; if (Overlay.open()) Overlay.move(); else if (nPos != null) nPos.invoke(a, x, y); });
        nScroll = glfwSetScrollCallback(w, (a, x, y) -> { if (Overlay.open()) Overlay.scroll(y); else if (Tweaks.scroll(y)) { } else if (nScroll != null) nScroll.invoke(a, x, y); });
        installed = true;
    }
    static boolean down(int k) { return keys.containsKey(k); }

    private static void key(long w, int k, int sc, int act, int mods) {
        try {
            if (act == GLFW_RELEASE && k == swallow) { swallow = -1; keys.remove(k); return; }
            if (Overlay.open()) { if (act != GLFW_RELEASE) { if (Menu.key(k, act == GLFW_REPEAT)) swallow = k; } return; }
            if (act == GLFW_PRESS && k == (int) Feature.SET.o("key") && Game.menuAllowed()) { swallow = k; Overlay.show(w); return; }
        } catch (Throwable t) { Overlay.fail(t); }
        if (act == GLFW_RELEASE) keys.remove(k); else keys.put(k, sc);
        if (nKey != null) nKey.invoke(w, k, sc, act, mods);
    }
    private static void button(long w, int b, int act, int mods) {
        if (Overlay.open()) { try { Overlay.button(b, act == GLFW_PRESS); } catch (Throwable t) { Overlay.fail(t); } return; }
        if (act == GLFW_PRESS) { buttons.add(b); if (b == 0) left.add(System.currentTimeMillis()); if (b == 1) right.add(System.currentTimeMillis()); } else buttons.remove(b);
        if (nBtn != null) nBtn.invoke(w, b, act, mods);
    }
    static int cps(Deque<Long> d) { long t = System.currentTimeMillis() - 1000; while (!d.isEmpty() && d.peekFirst() < t) d.pollFirst(); return d.size(); }

    /** Lässt für Minecraft alle Tasten los und gibt den Mauszeiger frei. */
    static void capture(long w) {
        for (Map.Entry<Integer, Integer> e : new ArrayList<>(keys.entrySet())) if (nKey != null) nKey.invoke(w, e.getKey(), e.getValue(), GLFW_RELEASE, 0);
        for (int b : new ArrayList<>(buttons)) if (nBtn != null) nBtn.invoke(w, b, GLFW_RELEASE, 0);
        keys.clear(); buttons.clear();
        grabbed = glfwGetInputMode(w, GLFW_CURSOR) == GLFW_CURSOR_DISABLED;
        double[] x = new double[1], y = new double[1]; glfwGetCursorPos(w, x, y); gx = x[0]; gy = y[0];
        if (grabbed) {
            glfwSetInputMode(w, GLFW_CURSOR, GLFW_CURSOR_NORMAL);
            int[] a = new int[1], b = new int[1]; glfwGetWindowSize(w, a, b); mx = a[0] / 2.0; my = b[0] / 2.0; glfwSetCursorPos(w, mx, my);
        } else { mx = gx; my = gy; }
    }
    static void release(long w) {
        if (grabbed && Game.screen() == null) { glfwSetInputMode(w, GLFW_CURSOR, GLFW_CURSOR_DISABLED); glfwSetCursorPos(w, gx, gy); }
        grabbed = false;
    }

    static String keyName(int k) {
        switch (k) {
            case -1: return "Keine"; case 32: return "Leertaste"; case 256: return "Esc"; case 257: return "Enter"; case 258: return "Tab"; case 259: return "Rücktaste";
            case 260: return "Einfg"; case 261: return "Entf"; case 262: return "Rechts"; case 263: return "Links"; case 264: return "Runter"; case 265: return "Hoch";
            case 266: return "Bild hoch"; case 267: return "Bild runter"; case 268: return "Pos1"; case 269: return "Ende"; case 280: return "Feststelltaste";
            case 340: return "Shift links"; case 341: return "Strg links"; case 342: return "Alt links"; case 344: return "Shift rechts"; case 345: return "Strg rechts"; case 346: return "Alt rechts";
        }
        if (k >= 290 && k <= 314) return "F" + (k - 289);
        if (k >= 320 && k <= 329) return "Num " + (k - 320);
        String n = null; try { n = glfwGetKeyName(k, 0); } catch (Throwable ignored) { }
        return n != null && !n.trim().isEmpty() ? n.toUpperCase(Locale.GERMANY) : "Taste " + k;
    }
}
