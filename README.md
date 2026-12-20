<div align="center">
  <img src="assets/banner.jpg" alt="LocalVault Banner" width="100%" />
  <h1>LocalVault</h1>
  <p><strong>Offline-first Linux password manager &amp; FIDO2 passkey vault.</strong></p>
  <p>
    <img src="https://img.shields.io/badge/Platform-Linux-informational?style=flat-square" alt="Linux" />
    <img src="https://img.shields.io/badge/UI-GTK4%20%2F%20Libadwaita-4A86CF?style=flat-square" alt="GTK4" />
    <img src="https://img.shields.io/badge/Extension-Manifest%20V3-34A853?style=flat-square" alt="Manifest V3" />
    <img src="https://img.shields.io/badge/Network-Offline%20Only-success?style=flat-square" alt="Offline Only" />
    <img src="https://img.shields.io/badge/License-MIT-blue?style=flat-square" alt="MIT License" />
  </p>
</div>

---

## Overview

**LocalVault** is a self-hosted, completely local password manager and FIDO2/WebAuthn passkey vault for Linux desktops. Every credential, TOTP secret, and passkey stays exclusively on your device inside an encrypted SQLite database—with zero cloud sync and zero network access in the daemon.

## How It Works

<p align="center">
  <img src="assets/architecture.jpg" alt="LocalVault Architecture" width="90%" />
</p>

1. **`vaultd` (Background Daemon)** — Runs as a hardened systemd user service (`IPAddressDeny=any`, `NoNewPrivileges=yes`, `LimitCORE=0`). Manages `~/.local/share/localvault/vault.db` and exposes a virtual FIDO2 authenticator via `/dev/uhid`.
2. **Unix Domain Socket IPC** — Clients communicate with `vaultd` using newline-delimited JSON over `${XDG_RUNTIME_DIR}/localvault/vaultd.sock`.
3. **`localvault-ui` (Desktop App)** — A native **GTK 4 / Libadwaita** interface for managing items, generating passwords, copying secrets (with 20-second Wayland clipboard auto-clear), and approving passkey user verification prompts.
4. **Browser Extension (Manifest V3)** — Connects via Native Messaging (`lvault-nm`) for site-matched autofill, credential save/update detection, and one-click TOTP copy.
5. **`lvault` (CLI)** — Lightweight command-line utility for inspecting status and interacting with `vaultd`.

## Repository Structure

```text
localvault/
├── assets/                 # README banner and architecture diagram
├── browser-extension/      # Chromium Manifest V3 companion extension
├── desktop/                # Linux .desktop launcher entry
├── docs/                   # Additional documentation
│   └── architecture.md
├── systemd/                # Hardened systemd user service unit
├── localvault-ui           # GTK 4 / Libadwaita desktop application (Python)
├── CONTRIBUTING.md
├── LICENSE
├── README.md
└── SECURITY.md
```

## Quick Start

### 1. Install the systemd service
```bash
mkdir -p ~/.config/systemd/user
cp systemd/localvaultd.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now localvaultd.service
```

### 2. Install the desktop UI & launcher
```bash
cp localvault-ui ~/.local/bin/localvault-ui
chmod +x ~/.local/bin/localvault-ui
cp desktop/localvault.desktop ~/.local/share/applications/
```

### 3. Load the browser extension
1. Open your Chromium-based browser and navigate to `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the `browser-extension/` directory.

### 4. Check daemon status
```bash
lvault status
```

## Security Highlights

- **Strict network isolation:** `vaultd` denies all IP networking at the systemd level (`IPAddressDeny=any`).
- **Protected storage:** Vault directory permissions `0700`, database permissions `0600`.
- **Safe clipboard handling:** Secrets copied from `localvault-ui` are automatically cleared after 20 seconds on Wayland (`wl-copy`/`wl-paste`) if unchanged.
- **Minimal extension permissions:** Only `nativeMessaging`, `activeTab`, and `storage`.

See [SECURITY.md](SECURITY.md) for the full security model and known hardening items.

## Documentation

- [Architecture Overview](docs/architecture.md)
- [Security Policy](SECURITY.md)
- [Contributing Guide](CONTRIBUTING.md)

## License

Licensed under the [MIT License](LICENSE).
