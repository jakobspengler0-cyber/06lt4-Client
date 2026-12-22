<p align="center"><img src="docs/logo.png" width="128" alt="06lt4 Client logo"></p>
<h1 align="center">06lt4 Client</h1>
<p align="center">A free launcher and in-game menu for Minecraft: Java Edition on Windows.</p>

![Launcher start page](docs/launcher.png)

## Features

**Launcher**
- Separate profiles for different Minecraft versions with Fabric, Quilt, Forge or NeoForge
- Install mods, resource packs and shaders from Modrinth and CurseForge, and modpacks from Modrinth
- Several profiles can run at the same time, each with its own account
- RAM settings, mod updates, screenshots and importing mods from other launchers

**In-game menu** (right shift, Fabric/Quilt, built for 1.14 to 26.2)
- HUD: FPS, CPS, keystrokes, coordinates, ping, clock and more, freely movable
- Zoom, toggle sprint, brightness, colour settings and motion blur

![In-game menu](docs/ingame-menu.png)

## Sign-in with Microsoft

Players sign in with their own Microsoft account through the device code flow. The launcher shows a code, and the password is only ever entered on Microsoft's website.

The access is used to:
1. confirm that the account has a Minecraft: Java Edition profile
2. load the player's name and skin
3. change the skin, only when the player asks for it
4. start the game with the player's own session

Direct launch only works with a signed-in account. **There is no offline or cracked mode.** The game can also be started through the official Minecraft Launcher.

**Status:** direct sign-in is waiting for approval of the app ID by Mojang and has only been tested against simulated servers so far. Until it is approved, the official Minecraft Launcher is used.

See [PRIVACY.md](PRIVACY.md) for what is stored and where.

## Project structure

| Folder | Content |
| --- | --- |
| `launcher/` | Desktop app (Electron, plain JavaScript) |
| `launcher/lib/auth.js` | Microsoft, Xbox and Minecraft sign-in |
| `launcher/lib/launch.js` | Downloads game files from Mojang and starts the game |
| `mod/` | In-game menu (Java, Fabric) |

Run the launcher from source with Node.js installed:

```
cd launcher
npx electron .
```

The user interface is in German.

## Credits

Fonts: Inter and Outfit (SIL Open Font License). Icons: Lucide (ISC). Built with Electron (MIT).

NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.
