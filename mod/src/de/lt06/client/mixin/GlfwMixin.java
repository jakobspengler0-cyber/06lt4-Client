package de.lt06.client.mixin;

import de.lt06.client.Overlay;
import org.lwjgl.glfw.GLFW;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Einziger Eingriff: kurz bevor das fertige Bild gezeigt wird, malt der Client darüber. */
@Mixin(value = GLFW.class, remap = false)
public class GlfwMixin {
    @Inject(method = "glfwSwapBuffers", at = @At("HEAD"), remap = false)
    private static void lt4client$frame(long window, CallbackInfo ci) {
        Overlay.frame(window);
    }
}
