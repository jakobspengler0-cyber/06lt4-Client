package de.lt06.client;

import java.lang.reflect.*;
import java.util.*;

/**
 * Zugriff auf Minecraft ohne feste Bindung an eine Version. Es werden der Reihe nach die Namen probiert, die Fabric
 * (1.14 - 1.21.11, "class_310") und Mojang (ab 26.1) benutzen. Fehlt etwas, bleibt nur die betroffene Anzeige aus.
 */
final class Game {
    private static final Map<String, Object> CACHE = new HashMap<>();
    private static final Object NONE = new Object();
    private static Class<?> mcClass; private static boolean looked;

    private static Class<?> cls(String... n) {
        for (String s : n) try { return Class.forName(s, false, Game.class.getClassLoader()); } catch (Throwable ignored) { } return null;
    }
    private static Field field(Class<?> c, String... names) {
        String key = c.getName() + "#" + names[0]; Object r = CACHE.get(key);
        if (r == null) {
            r = NONE;
            search: for (String n : names) for (Class<?> k = c; k != null; k = k.getSuperclass())
                try { Field f = k.getDeclaredField(n); f.setAccessible(true); r = f; break search; } catch (Throwable ignored) { }
            CACHE.put(key, r);
        }
        return r == NONE ? null : (Field) r;
    }
    private static Method method(Class<?> c, int args, String... names) {
        String key = c.getName() + "()" + names[0] + args; Object r = CACHE.get(key);
        if (r == null) {
            r = NONE;
            search: for (String n : names) for (Class<?> k = c; k != null; k = k.getSuperclass())
                for (Method m : k.getDeclaredMethods()) if (m.getName().equals(n) && m.getParameterCount() == args && !m.isBridge())
                    try { m.setAccessible(true); r = m; break search; } catch (Throwable ignored) { }
            if (r == NONE) for (Method m : c.getMethods()) if (Arrays.asList(names).contains(m.getName()) && m.getParameterCount() == args) { r = m; break; }
            CACHE.put(key, r);
        }
        return r == NONE ? null : (Method) r;
    }
    private static Object get(Object o, String... n) { try { Field f = o == null ? null : field(o.getClass(), n); return f == null ? null : f.get(o); } catch (Throwable t) { return null; } }
    private static Object call(Object o, String... n) { try { Method m = o == null ? null : method(o.getClass(), 0, n); return m == null ? null : m.invoke(o); } catch (Throwable t) { return null; } }

    static Object mc() {
        if (!looked) { looked = true; mcClass = cls("net.minecraft.class_310", "net.minecraft.client.Minecraft"); }
        if (mcClass == null) return null;
        try { Method m = method(mcClass, 0, "method_1551", "getInstance"); return m == null ? null : m.invoke(null); } catch (Throwable t) { return null; }
    }
    static Object player() { return get(mc(), "field_1724", "player"); }
    static Object options() { return get(mc(), "field_1690", "options"); }
    static boolean inWorld() { return player() != null; }
    static Object screen() {
        Object m = mc(), s = get(m, "field_1755", "screen");
        if (s == null) { Object gui = get(m, "gui"); s = call(gui, "screen"); if (s == null) s = get(gui, "screen"); }
        return s;
    }
    private static boolean is(Object o, String... names) {
        if (o == null) return false;
        for (Class<?> k = o.getClass(); k != null; k = k.getSuperclass()) if (Arrays.asList(names).contains(k.getName())) return true;
        return false;
    }
    /** Menü darf auf: im Spiel ohne offenes Fenster oder im Hauptmenü. Sonst würde die Taste beim Chatten stören. */
    static boolean menuAllowed() { Object s = screen(); return s == null || is(s, "net.minecraft.class_442", "net.minecraft.client.gui.screens.TitleScreen"); }
    static boolean chatOpen() { return is(screen(), "net.minecraft.class_408", "net.minecraft.client.gui.screens.ChatScreen"); }
    static boolean hudHidden() { return Boolean.TRUE.equals(get(options(), "field_1842", "hideGui")); }

    static double[] pos() {
        Object p = player(); if (p == null) return null;
        Object x = call(p, "method_23317", "getX"), y = call(p, "method_23318", "getY"), z = call(p, "method_23321", "getZ");
        if (x == null) { x = get(p, "field_5987"); y = get(p, "field_6010"); z = get(p, "field_6035"); }
        Object r = call(p, "method_36454", "getYRot"); if (r == null) r = get(p, "field_6031");
        if (!(x instanceof Number) || !(y instanceof Number) || !(z instanceof Number)) return null;
        return new double[]{((Number) x).doubleValue(), ((Number) y).doubleValue(), ((Number) z).doubleValue(), r instanceof Number ? ((Number) r).doubleValue() : Double.NaN};
    }
    static String server() { Object s = call(mc(), "method_1558", "getCurrentServer"); Object a = get(s, "field_3761", "ip"); return a == null ? null : a.toString(); }
    static int ping() {
        Object p = player(), n = call(mc(), "method_1562", "getConnection"), id = call(p, "method_5667", "getUUID");
        if (n == null || id == null) return -1;
        try {
            for (String s : new String[]{"method_2871", "getPlayerInfo"}) for (Method m : n.getClass().getMethods())
                if (m.getName().equals(s) && m.getParameterCount() == 1 && m.getParameterTypes()[0] == UUID.class) {
                    Object l = call(m.invoke(n, id), "method_2959", "getLatency"); return l instanceof Number ? ((Number) l).intValue() : -1;
                }
        } catch (Throwable ignored) { } return -1;
    }

    // ---- Optionen (ab 1.19 in einem Behälter, davor direkt als Zahl) ----
    private static final String[][] OPT = {{"method_41808", "fov", "field_1826"}, {"method_42473", "gamma", "field_1840"}, {"method_42495", "sensitivity", "field_1843"}};
    static final int FOV = 0, GAMMA = 1, SENS = 2;
    private static Object holder(int i) { return call(options(), OPT[i][0], OPT[i][1]); }
    static double opt(int i) {
        Object h = holder(i), v = h != null ? get(h, "field_37868", "value") : get(options(), OPT[i][2]);
        return v instanceof Number ? ((Number) v).doubleValue() : Double.NaN;
    }
    static void opt(int i, double x) {
        try {
            Object h = holder(i), o = h != null ? h : options();
            Field f = h != null ? field(h.getClass(), "field_37868", "value") : field(o.getClass(), OPT[i][2]);
            if (f == null) return; Object old = f.get(o);
            if (old instanceof Integer) f.set(o, (int) Math.round(x)); else if (old instanceof Double) f.set(o, x); else if (old instanceof Float) f.set(o, (float) x);
        } catch (Throwable ignored) { }
    }
    static boolean sprint() {
        Object k = get(options(), "field_1867", "keySprint"); if (k == null) return false;
        if (Boolean.TRUE.equals(call(k, "method_1434", "isDown"))) return true;
        try { Method m = method(k.getClass(), 1, "method_23481", "setDown"); if (m == null) return false; m.invoke(k, true); return true; } catch (Throwable t) { return false; }
    }
    static void sprintOff() {
        Object k = get(options(), "field_1867", "keySprint"); if (k == null || !Boolean.TRUE.equals(call(k, "method_1434", "isDown"))) return;
        try { Method m = method(k.getClass(), 1, "method_23481", "setDown"); if (m != null) m.invoke(k, false); } catch (Throwable ignored) { }
    }
}
