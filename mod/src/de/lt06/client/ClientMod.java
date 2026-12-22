package de.lt06.client;

import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.loader.api.FabricLoader;

public class ClientMod implements ClientModInitializer {
    @Override public void onInitializeClient() {
        String mc = FabricLoader.getInstance().getModContainer("minecraft")
                .map(c -> c.getMetadata().getVersion().getFriendlyString()).orElse("?");
        Cfg.init(FabricLoader.getInstance().getConfigDir().toFile(), mc);
    }
}
