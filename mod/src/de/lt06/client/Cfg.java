package de.lt06.client;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;

public final class Cfg {
    static final Properties P = new Properties();
    static File file;
    static String mc = "";
    static long dirtyAt;

    static void init(File dir, String version) {
        mc = version;
        file = new File(dir, "06lt4-client.properties");
        if (file.isFile()) try (Reader r = new InputStreamReader(new FileInputStream(file), StandardCharsets.UTF_8)) {
            P.load(r);
        } catch (Exception e) { System.err.println("[06lt4 Client] Einstellungen nicht lesbar: " + e); }
        for (Feature f : Feature.ALL) f.load();
    }
    static String get(String k, String d) { return P.getProperty(k, d); }
    static double num(String k, double d) {
        try { double v = Double.parseDouble(P.getProperty(k)); return Double.isNaN(v) || Double.isInfinite(v) ? d : v; }
        catch (Exception e) { return d; }
    }
    static void set(String k, Object v) {
        P.setProperty(k, String.valueOf(v));
        if (dirtyAt == 0) dirtyAt = System.currentTimeMillis();
    }
    /** Schreibt gebündelt und über eine Zwischendatei, damit ein Absturz nichts zerstört. */
    static void tick(boolean now) {
        if (dirtyAt == 0 || file == null || (!now && System.currentTimeMillis() - dirtyAt < 1500)) return;
        dirtyAt = 0;
        try {
            file.getParentFile().mkdirs();
            Path tmp = new File(file.getPath() + ".tmp").toPath();
            try (Writer w = Files.newBufferedWriter(tmp, StandardCharsets.UTF_8)) { P.store(w, "06lt4 Client"); }
            Files.move(tmp, file.toPath(), StandardCopyOption.REPLACE_EXISTING);
        } catch (Exception e) { System.err.println("[06lt4 Client] Speichern fehlgeschlagen: " + e); }
    }
}
