package de.lt06.client;

import static org.lwjgl.glfw.GLFW.*;

/** Spielfunktionen: Zoom, Dauersprint, Helligkeit, Ruhemodus. */
final class Tweaks {
    private static double z = 1, zTarget, fov = Double.NaN, sens = Double.NaN, gamma = Double.NaN;
    private static long last = System.nanoTime(); private static boolean sprinting;

    static boolean scroll(double dy) {
        if (Double.isNaN(fov) || zTarget <= 1) return false;
        zTarget = Math.max(1.5, Math.min(20, zTarget * Math.pow(1.15, dy))); return true;
    }
    static void tick(long w, double dt) {
        boolean play = Game.inWorld() && Game.screen() == null, input = play && !Overlay.open();
        // Zoom
        boolean hold = input && Feature.ZOOM.on && Input.down((int) Feature.ZOOM.o("key"));
        if (hold && zTarget <= 1) { zTarget = Feature.ZOOM.o("f"); if (Double.isNaN(fov)) { fov = Game.opt(Game.FOV); sens = Game.opt(Game.SENS); } }
        if (!hold) zTarget = 1;
        if (!Double.isNaN(fov)) {
            z = Feature.ZOOM.b("smooth") && play ? z + (zTarget - z) * Math.min(1, dt * 14) : zTarget;
            if (!hold && Math.abs(z - 1) < .02) { restoreZoom(); }
            else {
                Game.opt(Game.FOV, Math.max(1, Math.toDegrees(2 * Math.atan(Math.tan(Math.toRadians(fov) / 2) / z))));
                if (Feature.ZOOM.b("slow") && !Double.isNaN(sens)) Game.opt(Game.SENS, Math.max(0, (Math.cbrt(Math.pow(sens * .6 + .2, 3) / z) - .2) / .6));
            }
        }
        // Dauersprint
        if (Feature.SPRINT.on && input) sprinting = Game.sprint(); else if (sprinting) { sprinting = false; if (!Input.down(GLFW_KEY_LEFT_CONTROL)) Game.sprintOff(); }
        // Helligkeit: nur solange kein Fenster offen ist, damit Minecraft den Wert nie speichert
        if (Feature.BRIGHT.on && play) {
            if (Double.isNaN(gamma)) gamma = Game.opt(Game.GAMMA);
            if (!Double.isNaN(gamma)) Game.opt(Game.GAMMA, Feature.BRIGHT.o("g"));
        } else if (!Double.isNaN(gamma)) { Game.opt(Game.GAMMA, gamma); gamma = Double.NaN; }
        // Ruhemodus
        if (Feature.BG.on && Game.inWorld() && glfwGetWindowAttrib(w, GLFW_FOCUSED) == 0) {
            long rest = (long) (1e9 / Feature.BG.o("fps")) - (System.nanoTime() - last);
            if (rest > 0) try { Thread.sleep(rest / 1000000); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
        }
        last = System.nanoTime();
    }
    private static void restoreZoom() { Game.opt(Game.FOV, fov); if (!Double.isNaN(sens)) Game.opt(Game.SENS, sens); fov = sens = Double.NaN; z = 1; }
    static void restoreAll() { if (!Double.isNaN(fov)) restoreZoom(); if (!Double.isNaN(gamma)) { Game.opt(Game.GAMMA, gamma); gamma = Double.NaN; } }
}
