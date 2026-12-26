# Privacy

Larp Client has no server of its own and collects no usage data.

**Stored on your PC**
- Sign-in tokens, encrypted with the Windows user account. Your password is never seen or stored by the launcher.
- Player name, player ID and skin address of the accounts you add
- Instances, mods, worlds and settings

**Services the launcher connects to**
- Microsoft, Xbox Live and Minecraft services: sign-in, profile and skin
- Mojang: versions, game files and Java
- Fabric, Quilt, Forge and NeoForge: mod loaders
- Modrinth: search, icons and downloads
- GitHub: checks for new versions of Larp Client and downloads them

These services receive your IP address, as with any internet connection. To check for mod updates, checksums of your mod files are sent to Modrinth.

**Removing your data**
Signing out in the launcher deletes that account's tokens from your PC. All other data is in `%APPDATA%\.06lt4-client3`. You can also revoke access at https://account.live.com/consent/Manage.
