# Kill Sound — OpenCode plugin

[![CI](https://github.com/RobertBrown227/opencode-kill-sound/actions/workflows/ci.yml/badge.svg)](https://github.com/RobertBrown227/opencode-kill-sound/actions/workflows/ci.yml)

Plays a sound when an OpenCode session finishes a turn.

Bundles the Battlefield 1 body-kill sound (`sounds/bf1-bodykill.ogg`) as the
default. You can add your own audio files, pick one from the desktop settings
dialog, or point the `sound` option at any file on disk.

## Features

- **Turn-complete sound** — plays once when a turn finishes, with a shared lock
  so bursts of events never double-fire.
- **Configurable sound** — set a `sound` path in `opencode.json(c)` plugin
  options, or pick a sound from the desktop dialog.
- **Desktop sound picker** — titlebar "Kill sound" pill opens a dialog with the
  bundled sound plus any audio files in `~/.config/opencode/sounds/`, a volume
  slider, mute toggle, and preview button.
- **Portable paths** — honours `$XDG_CONFIG_HOME` (defaults to
  `~/.config/opencode`) and never hardcodes a home directory.
- **Graceful fallbacks** — missing sound files fall back to the next available
  sound; missing audio players fail silently instead of crashing the server.

## Requirements

- OpenCode V2 (built against the `@opencode/plugin` 2.2.5 API).
- OpenCode Desktop for the titlebar "Kill sound" button and sound picker. The
  turn-end sound itself is played by the server part, so it also fires in the
  terminal / headless.
- One audio player on your `PATH`: `pw-play` (PipeWire), `paplay`
  (PulseAudio), `mpv`, or `ffplay` (FFmpeg). Players are tried in that order.
- `flock` (standard on Linux) stops overlapping turns from playing the sound
  twice; without it the sound still plays directly.
- No `npm install` is needed to use the plugin; OpenCode provides
  `@opencode/plugin` and `effect` at runtime.

## Install

1. Clone into your OpenCode plugins directory:

   ```sh
   mkdir -p ~/.config/opencode/plugins
   git clone https://github.com/RobertBrown227/opencode-kill-sound.git \
     ~/.config/opencode/plugins/kill-sound
   ```

   (If you set `XDG_CONFIG_HOME`, use `$XDG_CONFIG_HOME/opencode/plugins` and
   `$XDG_CONFIG_HOME/opencode/opencode.json(c)` instead. Prefer a zip? Use
   GitHub's **Code → Download ZIP**, unzip it so the folder is named
   `kill-sound`, and move it there.)

2. Add it to your global `~/.config/opencode/opencode.json` (or
   `opencode.jsonc`):

   ```jsonc
   {
     "plugins": [
       {
         "package": "/home/YOUR_USER/.config/opencode/plugins/kill-sound"
       }
     ]
   }
   ```

   Replace `/home/YOUR_USER` with your actual home path (write it out; `~` and
   `$HOME` are not expanded in the config). If you already have a `plugins`
   array, add the object to it. Config changes apply live.

3. Make sure a player such as `pw-play`, `paplay`, `mpv`, or `ffplay` is
   installed. The plugin is silent (by design) when none is found.

## Using it

- **Desktop:** click the **Kill sound** pill in the titlebar. The dialog lets
  you pick the sound, adjust volume, mute/unmute, and preview.
- **Commands:** "Kill sound settings" opens the same dialog; "Toggle kill
  sound" mutes or unmutes.
- **Add sounds:** drop `.ogg`, `.oga`, `.opus`, `.wav`, `.mp3`, `.flac`,
  `.m4a`, `.aac`, or `.webm` files into:

  ```text
  ~/.config/opencode/sounds/
  ```

  They appear in the sound picker when the dialog opens (reopen it to refresh).

## Choosing a sound

Default: the bundled `sounds/bf1-bodykill.ogg`.

You can also set the default in `opencode.json(c)`:

```jsonc
{
  "plugins": [
    {
      "package": "/home/YOUR_USER/.config/opencode/plugins/kill-sound",
      "options": {
        // Absolute path, ~/... path, or relative to ~/.config/opencode
        "sound": "sounds/my-favourite.mp3"
      }
    }
  ]
}
```

Sound priority, highest first:

1. A sound picked in the desktop dialog. This is saved to
   `~/.config/opencode/sounds/kill-sound.sound` and overrides the option.
2. The `sound` plugin option above.
3. The bundled `bf1-bodykill.ogg`.

To go back to the `sound` option after picking something in the dialog, delete
`~/.config/opencode/sounds/kill-sound.sound` (or pick again in the dialog).

Other state files (kept next to the sounds):

- `kill-sound.volume` — 0–100 volume.
- `kill-sound.muted` — present while muted.
- `kill-sound.sound` — absolute path of the sound picked in the dialog.

## Notes

- If the selected sound file is missing, the plugin falls back to the next
  available sound (option, then bundled default) instead of failing loudly.
- The plugin only listens for turn-end events (`session.step.ended` with a
  `stop`/`length` finish, `session.idle`, idle `session.status`, and
  `session.execution.*`); it does not record audio or send anything anywhere.
- **Bundled audio:** `sounds/bf1-bodykill.ogg` is game audio from Battlefield 1
  and is included only as a personal default. It is not covered by this
  project's MIT license — replace it with your own audio if you need a clean
  license or plan to redistribute the repo.

## Development

`dist/` is committed so cloned/copied plugin directories load without a build
step. After changing `index.ts`, `src/audio.ts`, or `src/gui.tsx`, rebuild and
commit the updated `dist/`:

```sh
npm ci
npm run typecheck
npm run build
```

Project layout:

```text
index.ts              server part: turn-end detection and play()
src/audio.ts          sound resolution, state files, player discovery
src/gui.tsx           desktop part: titlebar pill, commands, settings dialog
dist/                 built server part (index.js, src/audio.js) and GUI bundle
sounds/               bundled default sound
```

CI runs `npm ci`, `npm run typecheck`, `npm run build`, and fails if the
committed `dist/` differs from a fresh build.

## License

[MIT](LICENSE)
