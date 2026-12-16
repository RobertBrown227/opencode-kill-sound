# Changelog

## 0.2.0 — 2026-12-16

- Add configurable sound path via the `sound` plugin option in `opencode.json(c)`.
- Add a sound picker to the desktop settings dialog, listing the bundled sound
  and audio files from `~/.config/opencode/sounds/`.
- Support `.ogg`, `.oga`, `.opus`, `.wav`, `.mp3`, `.flac`, `.m4a`, `.aac`, and
  `.webm` sound files with fallback when a selected file is missing.
- Bundle `bf1-bodykill.ogg` inside the plugin package and resolve the bundled
  sound relative to the plugin instead of a hardcoded home path.
- Use `$XDG_CONFIG_HOME` / `~/.config/opencode` and a user-scoped lock file.
- Add README, MIT license, and CI workflow.

## 0.1.0

- Initial local version: played `bf1-bodykill.ogg` when a turn ended, with a
  desktop titlebar mute button, volume slider, and preview.
