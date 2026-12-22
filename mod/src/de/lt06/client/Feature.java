package de.lt06.client;

import java.util.*;

/** Ein Schalter im Menü samt seinen Optionen. */
public final class Feature {
    static final int BOOL = 0, RANGE = 1, KEY = 2, CHOICE = 3;

    static final class Opt {
        final String id, name, unit; final int type; final double def, min, max, step; final String[] names;
        double v; Feature f;
        Opt(String id, String name, int type, double def, double min, double max, double step, String unit, String... names) {
            this.id = id; this.name = name; this.type = type; this.def = v = def; this.min = min; this.max = max;
            this.step = step; this.unit = unit; this.names = names;
        }
        void set(double x) {
            if (type == RANGE) x = Math.max(min, Math.min(max, Math.round(x / step) * step));
            if (x == v) return;
            v = x; Cfg.set(f.id + "." + id, x);
        }
        String text() {
            if (type == KEY) return Input.keyName((int) v);
            if (type == CHOICE) return names[(int) v];
            return (step >= 1 ? String.valueOf(Math.round(v)) : String.format(Locale.GERMANY, "%.1f", v)) + unit;
        }
    }

    static final List<Feature> ALL = new ArrayList<>();
    final String id, name, desc, icon, cat; final boolean def; final Opt[] opts;
    boolean on; float anim;

    Feature(String id, String cat, String icon, String name, String desc, boolean def, Opt... o) {
        this.id = id; this.cat = cat; this.icon = icon; this.name = name; this.desc = desc; this.def = on = def; opts = o;
        for (Opt x : o) x.f = this;
        ALL.add(this);
    }
    void load() {
        on = Boolean.parseBoolean(Cfg.get(id, String.valueOf(def)));
        for (Opt o : opts) {
            double x = Cfg.num(id + "." + o.id, o.def);
            if (o.type == RANGE) x = Math.max(o.min, Math.min(o.max, x));
            if (o.type == CHOICE) x = Math.max(0, Math.min(o.names.length - 1, (int) x));
            if (o.type == KEY) x = (int) Math.max(-1, Math.min(348, x));
            o.v = x;
        }
        anim = on ? 1 : 0;
    }
    void toggle() { on = !on; Cfg.set(id, on); }
    void reset() { if (on != def) toggle(); for (Opt o : opts) if (o.v != o.def) { o.v = o.def; Cfg.set(id + "." + o.id, o.def); } }
    double o(String k) { for (Opt x : opts) if (x.id.equals(k)) return x.v; throw new IllegalArgumentException(k); }
    boolean b(String k) { return o(k) > .5; }

    static Opt bool(String id, String n, boolean d) { return new Opt(id, n, BOOL, d ? 1 : 0, 0, 1, 1, ""); }
    static Opt range(String id, String n, double d, double lo, double hi, double st, String u) { return new Opt(id, n, RANGE, d, lo, hi, st, u); }
    static Opt key(String id, String n, int d) { return new Opt(id, n, KEY, d, 0, 0, 1, ""); }
    static Opt choice(String id, String n, int d, String... c) { return new Opt(id, n, CHOICE, d, 0, 0, 1, "", c); }

    // ---- HUD ----
    static final Feature
        FPS = new Feature("fps", "hud", "fps", "FPS", "Bilder pro Sekunde", true),
        CPS = new Feature("cps", "hud", "cps", "CPS", "Klicks pro Sekunde, links und rechts", true),
        KEYS = new Feature("keys", "hud", "keys", "Tasten", "Zeigt WASD, Leertaste und Maus", true,
            bool("mouse", "Maustasten zeigen", true), bool("space", "Leertaste zeigen", true)),
        COORDS = new Feature("coords", "hud", "coords", "Koordinaten", "Position und Blickrichtung", true,
            bool("dir", "Himmelsrichtung", true)),
        PING = new Feature("ping", "hud", "ping", "Ping", "Verbindung zum Server in ms", true),
        CLOCK = new Feature("clock", "hud", "clock", "Uhrzeit", "Echte Uhrzeit im Spiel", false,
            bool("sec", "Sekunden zeigen", false)),
        TIME = new Feature("time", "hud", "time", "Spielzeit", "Wie lange du schon spielst", false),
        RAM = new Feature("ram", "hud", "ram", "RAM", "Belegter Arbeitsspeicher", false),
        SERVER = new Feature("server", "hud", "server", "Server", "Adresse des Servers", false),
    // ---- Spiel ----
        ZOOM = new Feature("zoom", "game", "zoom", "Zoom", "Taste halten, Mausrad ändert die Stärke", true,
            key("key", "Taste", 67), range("f", "Vergrößerung", 4, 2, 10, .5, "x"),
            bool("smooth", "Weicher Übergang", true), bool("slow", "Maus langsamer beim Zoomen", true)),
        SPRINT = new Feature("sprint", "game", "sprint", "Dauersprint", "Immer sprinten, ohne Taste zu halten", false),
        BRIGHT = new Feature("bright", "game", "bright", "Volle Helligkeit", "Alles hell. Nicht auf jedem Server erlaubt", false,
            range("g", "Stärke", 10, 2, 15, 1, "")),
        BG = new Feature("bg", "game", "bg", "Ruhemodus", "Weniger FPS, wenn du im anderen Fenster bist", true,
            range("fps", "FPS im Hintergrund", 15, 5, 60, 5, "")),
    // ---- Grafik ----
        COLOR = new Feature("color", "gfx", "color", "Farben", "Sättigung, Kontrast und Helligkeit", false,
            range("sat", "Sättigung", 130, 0, 200, 5, " %"), range("con", "Kontrast", 105, 50, 150, 5, " %"),
            range("bri", "Helligkeit", 100, 50, 150, 5, " %")),
        BLUR = new Feature("blur", "gfx", "blur", "Bewegungsunschärfe", "Weiche Bewegungen beim Umschauen", false,
            range("s", "Stärke", 40, 10, 80, 5, " %")),
    // ---- Einstellungen ----
        SET = new Feature("client", "set", "set", "Client", "", true,
            key("key", "Menü-Taste", 344), choice("accent", "Akzentfarbe", 0, "Lila", "Blau", "Pink", "Grün", "Orange", "Rot"),
            range("menu", "Menü-Größe", 100, 70, 140, 5, " %"), range("hud", "HUD-Größe", 100, 60, 200, 5, " %"),
            range("bg", "HUD-Hintergrund", 70, 0, 100, 5, " %"), bool("hide", "HUD in Menüs ausblenden", true));

    static final int[] ACCENTS = {0x8B5CF6, 0x3B82F6, 0xEC4899, 0x22C55E, 0xF97316, 0xEF4444};
    static int accent() { return ACCENTS[(int) SET.o("accent")]; }
}
