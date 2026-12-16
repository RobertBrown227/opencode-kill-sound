/**
 * Shared audio plumbing for the kill-sound plugin: where sounds and settings
 * live, which sound is selected, and the player that actually makes the noise.
 * Both the server part (../index.ts) and the desktop part (./gui.tsx) import
 * this, so a sound or volume change is picked up by the next turn without a
 * restart.
 *
 * Sound selection, from highest priority:
 *   1. the sound picked in the desktop dialog (stored in SOUND_SELECTION_FILE)
 *   2. the `sound` plugin option from opencode.json(c)
 *   3. the bundled bf1-bodykill.ogg shipped with the plugin
 */

import { spawn } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { basename, dirname, extname, isAbsolute, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

/** `~/.config/opencode`, or `$XDG_CONFIG_HOME/opencode` when set. */
export const CONFIG_DIR = process.env.XDG_CONFIG_HOME
  ? join(process.env.XDG_CONFIG_HOME, "opencode")
  : join(homedir(), ".config", "opencode")

/** Drop extra audio files here and they show up in the desktop sound picker. */
export const SOUNDS_DIR = join(CONFIG_DIR, "sounds")

/** While this file exists the sound is muted. */
export const MUTE_FILE = join(SOUNDS_DIR, "kill-sound.muted")

/** Plain decimal 0-100, written by the volume slider in ./gui.tsx. */
export const VOLUME_FILE = join(SOUNDS_DIR, "kill-sound.volume")

/** Absolute path of the sound picked in ./gui.tsx. */
export const SOUND_SELECTION_FILE = join(SOUNDS_DIR, "kill-sound.sound")

export const DEFAULT_VOLUME = 80

const AUDIO_EXTENSIONS = new Set([
  ".ogg",
  ".oga",
  ".opus",
  ".wav",
  ".mp3",
  ".flac",
  ".m4a",
  ".aac",
  ".webm",
])

export type SoundOption = {
  path: string
  name: string
  bundled: boolean
}

// Shared across every plugin instance so a burst of events is one sound.
const LOCK = join(tmpdir(), `opencode-kill-sound-${process.getuid?.() ?? "user"}.lock`)

// The server part runs from dist/src/audio.js (ESM); the desktop bundle runs
// from dist/gui-experimental.cjs (CJS). Resolve the package root from both.
const moduleDir =
  typeof __dirname === "string" ? __dirname : dirname(fileURLToPath(import.meta.url))

const BUNDLED_SOUND =
  [resolve(moduleDir, "..", "..", "sounds", "bf1-bodykill.ogg"), resolve(moduleDir, "..", "sounds", "bf1-bodykill.ogg")].find(
    (candidate) => existsSync(candidate),
  ) ?? resolve(moduleDir, "..", "..", "sounds", "bf1-bodykill.ogg")

type Player = {
  command: string
  args(volume: number): string[]
}

// Ordered by preference. pw-play and paplay are the cheap ones; mpv/ffplay are
// fallbacks. Every player takes the same 0-100 volume, converted per tool.
const PLAYERS: Player[] = [
  { command: "pw-play", args: (v) => [`--volume=${(v / 100).toFixed(3)}`] },
  { command: "paplay", args: (v) => [`--volume=${Math.round((v / 100) * 65536)}`] },
  { command: "mpv", args: (v) => ["--no-video", "--really-quiet", `--volume=${v}`] },
  { command: "ffplay", args: (v) => ["-nodisp", "-autoexit", "-loglevel", "quiet", "-volume", String(v)] },
]

function ensureSoundsDir(): void {
  mkdirSync(SOUNDS_DIR, { recursive: true })
}

export function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_VOLUME
  return Math.min(100, Math.max(0, Math.round(value)))
}

export function readVolume(): number {
  try {
    return clampVolume(Number(readFileSync(VOLUME_FILE, "utf8").trim()))
  } catch {
    return DEFAULT_VOLUME
  }
}

export function writeVolume(value: number): number {
  const volume = clampVolume(value)
  ensureSoundsDir()
  writeFileSync(VOLUME_FILE, String(volume))
  return volume
}

export function isMuted(): boolean {
  return existsSync(MUTE_FILE)
}

export function setMuted(muted: boolean): boolean {
  if (muted) {
    ensureSoundsDir()
    writeFileSync(MUTE_FILE, "")
  } else if (existsSync(MUTE_FILE)) {
    unlinkSync(MUTE_FILE)
  }
  return existsSync(MUTE_FILE)
}

/** Expands `~` and resolves relative paths against `~/.config/opencode`. */
function resolvePath(input: string): string {
  if (input === "~") return homedir()
  if (input.startsWith("~/") || input.startsWith("~\\")) return join(homedir(), input.slice(2))
  return isAbsolute(input) ? input : resolve(CONFIG_DIR, input)
}

/** Reads the `sound` option from opencode.json(c) plugin options, if any. */
export function soundOption(options?: Record<string, unknown>): string | undefined {
  const raw = options?.sound
  if (typeof raw !== "string") return undefined
  const trimmed = raw.trim()
  return trimmed ? resolvePath(trimmed) : undefined
}

export function readSelectedSound(): string | undefined {
  try {
    const value = readFileSync(SOUND_SELECTION_FILE, "utf8").trim()
    return value || undefined
  } catch {
    return undefined
  }
}

export function writeSelectedSound(path: string): string {
  ensureSoundsDir()
  writeFileSync(SOUND_SELECTION_FILE, path)
  return path
}

function isAudioFile(path: string): boolean {
  return AUDIO_EXTENSIONS.has(extname(path).toLowerCase())
}

function soundName(path: string): string {
  return basename(path, extname(path))
}

/** The sound that will play next, given the plugin option as fallback. */
export function resolveSound(optionSound?: string): string {
  for (const candidate of [readSelectedSound(), optionSound, BUNDLED_SOUND]) {
    if (candidate && existsSync(candidate)) return candidate
  }
  return BUNDLED_SOUND
}

/** Every sound the desktop picker can show. */
export function listSounds(optionSound?: string): SoundOption[] {
  const seenPaths = new Set<string>()
  const result: SoundOption[] = []

  const add = (path: string, bundled: boolean) => {
    const resolved = resolve(path)
    if (!existsSync(resolved) || seenPaths.has(resolved)) return
    seenPaths.add(resolved)
    result.push({ path: resolved, name: soundName(resolved), bundled })
  }

  let localFiles: string[] = []
  try {
    localFiles = readdirSync(SOUNDS_DIR, { withFileTypes: true })
      .filter((entry) => entry.isFile() && isAudioFile(entry.name))
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b))
  } catch {
    // No sounds folder yet; the bundled sound still works.
  }

  add(BUNDLED_SOUND, true)
  for (const name of localFiles) add(join(SOUNDS_DIR, name), false)

  // Keep a configured or previously picked file selectable even when it lives
  // outside the sounds folder.
  for (const extra of [optionSound, readSelectedSound()]) {
    if (!extra) continue
    if (!existsSync(extra) || !statSync(extra).isFile()) continue
    add(extra, resolve(extra) === resolve(BUNDLED_SOUND))
  }

  return result
}

function findPlayer(): Player | undefined {
  const dirs = (process.env.PATH ?? "").split(":")
  return PLAYERS.find((player) => dirs.some((dir) => dir && existsSync(join(dir, player.command))))
}

/**
 * Plays the selected (or fallback) sound, unless muted. `force` previews it
 * from the settings dialog even while muted.
 */
export function play({ force = false, sound }: { force?: boolean; sound?: string } = {}): void {
  if (!force && isMuted()) return

  const file = resolveSound(sound)
  if (!existsSync(file)) return

  const player = findPlayer()
  if (!player) return

  const args = [...player.args(readVolume()), file]

  // flock -n gives up immediately if another instance is already playing.
  const child = spawn("flock", ["-n", LOCK, player.command, ...args], {
    detached: true,
    stdio: "ignore",
  })

  child.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") return
    // No flock: play directly.
    const direct = spawn(player.command, args, { detached: true, stdio: "ignore" })
    direct.on("error", () => {
      // No player either; nothing to play.
    })
    direct.unref()
  })

  child.unref()
}
