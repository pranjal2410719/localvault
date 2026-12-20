# Contributing to LocalVault

Thank you for your interest in contributing to LocalVault!

## Repository Layout

- `localvault-ui` — GTK 4 / Libadwaita desktop application (Python 3)
- `browser-extension/` — Chromium Manifest V3 companion extension
- `systemd/localvaultd.service` — Hardened systemd user service definition for `vaultd`
- `desktop/localvault.desktop` — Linux desktop entry
- `docs/` — Architecture and usage documentation

## Development Guidelines

1. Never commit personal vault databases (`*.db`), sockets (`*.sock`), or private keys.
2. Keep DOM updates in `browser-extension/` XSS-safe (`textContent` over `innerHTML`).
3. Use list-form `subprocess` calls in Python (never `shell=True`).
4. Keep permissions minimal in `manifest.json` and `systemd/localvaultd.service`.

## Submitting Changes

1. Fork the repository and create a feature branch.
2. Test your changes locally against a running `vaultd` instance.
3. Open a pull request describing what changed and how you verified it.
