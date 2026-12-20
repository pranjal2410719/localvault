# Architecture Overview

LocalVault separates storage, cryptography, user interface, and browser integration into distinct local components connected over a private Unix domain socket.

## Components

| Component | Path | Role |
| :--- | :--- | :--- |
| **`vaultd`** | `~/.local/bin/vaultd` | Background daemon managing the SQLite vault and virtual FIDO2 device (`/dev/uhid`). |
| **`lvault`** | `~/.local/bin/lvault` | Command-line client for querying and managing `vaultd`. |
| **`lvault-nm`** | `~/.local/bin/lvault-nm` | Native Messaging host bridging Chromium extensions to `vaultd`. |
| **`localvault-ui`** | `./localvault-ui` | GTK 4 / Libadwaita desktop app and passkey UV prompt. |
| **Browser Extension** | `./browser-extension/` | Manifest V3 extension for autofill, credential capture, TOTP, and passkey UI. |

## Data Flow

1. All clients (`localvault-ui`, `lvault`, and `lvault-nm`) communicate with `vaultd` using newline-delimited JSON over `${XDG_RUNTIME_DIR}/localvault/vaultd.sock`.
2. `vaultd` persists encrypted data in `~/.local/share/localvault/vault.db` (SQLite in WAL mode, permissions `0600`).
3. For WebAuthn / FIDO2 requests, `vaultd` exposes a virtual authenticator via `/dev/uhid` and triggers `UVPromptApp` in `localvault-ui` to confirm user presence.
4. `vaultd` itself has no network access (`IPAddressDeny=any`).
