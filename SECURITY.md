# Security Policy

LocalVault is an offline-first password manager and FIDO2 passkey vault designed to keep all secrets strictly on the user's device.

## Security Model

- **Zero network access:** `vaultd` runs under systemd with `IPAddressDeny=any` and `RestrictAddressFamilies=AF_UNIX AF_NETLINK`.
- **No core dumps:** `LimitCORE=0` prevents secret material from being written to disk on crash.
- **Least privilege:** `NoNewPrivileges=yes` prevents privilege escalation.
- **Strict file permissions:** The vault directory (`~/.local/share/localvault`) is `0700` and `vault.db` is `0600`.
- **Clipboard hygiene:** `localvault-ui` auto-clears copied secrets after 20 seconds via `wl-copy` / `wl-paste` only if the clipboard still contains the copied secret.

## Known Hardening Items

- In `browser-extension/background.js`, restrict the `native` message relay with an operation allowlist for tab/content-script senders.
- In `localvault-ui`, prefer passing secrets to `ydotool` via stdin instead of CLI arguments.
- In `browser-extension/popup.js`, replace the `innerHTML` error render with `textContent`.

## Reporting a Vulnerability

Please report security issues privately via GitHub Security Advisories instead of opening a public issue.
