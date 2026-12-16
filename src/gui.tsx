import { Schema } from "effect"
import { statSync } from "node:fs"
import { createSignal, For } from "solid-js"
import { Command, Ipc, Plugin, TitlebarItem } from "@opencode/plugin/gui"
import {
  isMuted,
  listSounds,
  play,
  readVolume,
  resolveSound,
  setMuted,
  soundOption,
  writeSelectedSound,
  writeVolume,
  type SoundOption,
} from "./audio"

const KillSound = Ipc.define({
  id: "kill-sound.settings",
  methods: {
    muted: { output: Schema.Boolean },
    toggle: { output: Schema.Boolean },
    volume: { output: Schema.Number },
    setVolume: { input: Schema.Number, output: Schema.Number },
    sound: { output: Schema.String },
    sounds: {
      output: Schema.Array(
        Schema.Struct({
          path: Schema.String,
          name: Schema.String,
          bundled: Schema.Boolean,
        }),
      ),
    },
    setSound: { input: Schema.String, output: Schema.String },
    preview: { output: Schema.Boolean },
  },
})

const definition = Plugin.define({
  i18n: {
    en: {
      "command.toggle": "Toggle kill sound",
      "command.toggle.desc": "Mute or unmute the turn-complete sound.",
      "command.settings": "Kill sound settings",
      "command.settings.desc": "Pick the turn-complete sound, set its volume or mute it.",
      "pill.settings": "Kill sound",
      "pill.on": "Kill sound is on",
      "pill.off": "Kill sound is muted",
      "dialog.title": "Kill sound",
      "dialog.done": "Done",
      "sound.label": "Sound",
      "sound.hint": "Pick a sound, or drop more audio files in ~/.config/opencode/sounds.",
      "sound.bundled": "bundled",
      "volume.label": "Volume",
      "volume.hint": "The turn-complete sound plays at this level.",
      "mute.label": "Mute",
      "mute.desc": "Silence the sound without changing the volume.",
      "preview": "Preview",
      "toast.failed": "Kill sound settings failed",
    },
  },
})

const setup: Plugin.Setup<typeof definition> = (ctx) => {
  const ipc = ctx.main(KillSound)
  const [muted, setMuted] = createSignal(false)
  const [volume, setVolume] = createSignal(80)
  const [sound, setSound] = createSignal("")
  const [sounds, setSounds] = createSignal<SoundOption[]>([])

  const applyList = (list: readonly { path: string; name: string; bundled: boolean }[]) => {
    setSounds(list.map((item) => ({ path: item.path, name: item.name, bundled: item.bundled })))
  }

  void Promise.all([ipc.muted(), ipc.volume(), ipc.sound(), ipc.sounds()])
    .then(([nextMuted, nextVolume, nextSound, nextSounds]) => {
      setMuted(nextMuted)
      setVolume(nextVolume)
      setSound(nextSound)
      applyList(nextSounds)
    })
    .catch(() => {
      // Main process not ready yet; the controls still work when clicked.
    })

  const fail = () => ctx.toast.show({ title: ctx.t("toast.failed"), variant: "error" })

  const toggle = async () => {
    try {
      setMuted(await ipc.toggle())
    } catch {
      fail()
    }
  }

  const setMute = async (next: boolean) => {
    if (next === muted()) return
    await toggle()
  }

  const commitVolume = async (next: number) => {
    setVolume(next)
    try {
      setVolume(await ipc.setVolume(next))
    } catch {
      fail()
    }
  }

  const chooseSound = async (path: string) => {
    try {
      setSound(await ipc.setSound(path))
    } catch {
      fail()
    }
  }

  const preview = async () => {
    try {
      setVolume(await ipc.setVolume(volume()))
      await ipc.preview()
    } catch {
      fail()
    }
  }

  const openSettings = () => {
    void Promise.all([ipc.sounds(), ipc.sound()])
      .then(([nextSounds, nextSound]) => {
        applyList(nextSounds)
        setSound(nextSound)
      })
      .catch(() => {})

    ctx.dialogs.open((dialog) => (
      <ctx.ui.Dialog
        title={ctx.t("dialog.title")}
        footer={
          <ctx.ui.Button variant="contrast" onClick={() => dialog.close()}>
            {ctx.t("dialog.done")}
          </ctx.ui.Button>
        }
      >
        <div style={{ display: "flex", "flex-direction": "column", gap: "18px" }}>
          <div>
            <div style={{ "margin-bottom": "6px" }}>{ctx.t("sound.label")}</div>
            <select
              aria-label={ctx.t("sound.label")}
              value={sound()}
              onChange={(event) => void chooseSound(event.currentTarget.value)}
              style={{
                width: "100%",
                "font-size": "13px",
                padding: "6px 8px",
                "border-radius": "6px",
                border: "1px solid rgba(127, 127, 127, 0.35)",
                background: "transparent",
                color: "inherit",
              }}
            >
              <For each={sounds()}>
                {(item) => (
                  <option value={item.path}>
                    {item.bundled ? `${item.name} (${ctx.t("sound.bundled")})` : item.name}
                  </option>
                )}
              </For>
            </select>
            <p style={{ margin: "6px 0 0" }}>{ctx.t("sound.hint")}</p>
          </div>
          <div>
            <div style={{ display: "flex", "justify-content": "space-between", "margin-bottom": "6px" }}>
              <span>{ctx.t("volume.label")}</span>
              <span>{volume()}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              step="1"
              value={volume()}
              aria-label={ctx.t("volume.label")}
              style={{ width: "100%" }}
              onInput={(event) => setVolume(Number(event.currentTarget.value))}
              onChange={(event) => void commitVolume(Number(event.currentTarget.value))}
            />
            <p style={{ margin: "6px 0 0" }}>{ctx.t("volume.hint")}</p>
          </div>
          <ctx.ui.Switch
            label={ctx.t("mute.label")}
            description={ctx.t("mute.desc")}
            checked={muted()}
            onChange={(next) => void setMute(next)}
          />
          <div>
            <ctx.ui.Button icon="outline-wave-audio" onClick={() => void preview()}>
              {ctx.t("preview")}
            </ctx.ui.Button>
          </div>
        </div>
      </ctx.ui.Dialog>
    ))
  }

  ctx.add(Command, (): Command => ({
    id: "toggle",
    get title() {
      return ctx.t("command.toggle")
    },
    get description() {
      return ctx.t("command.toggle.desc")
    },
    keywords: "kill sound mute unmute bf1 bodykill turn complete",
    run: () => void toggle(),
  }))

  ctx.add(Command, (): Command => ({
    id: "settings",
    get title() {
      return ctx.t("command.settings")
    },
    get description() {
      return ctx.t("command.settings.desc")
    },
    keywords: "kill sound volume slider level pick choose sound bf1 bodykill turn complete",
    run: openSettings,
  }))

  ctx.add(TitlebarItem, (): TitlebarItem => ({
    id: "settings-toggle",
    label: ctx.t("pill.settings"),
    title: muted() ? ctx.t("pill.off") : ctx.t("pill.on"),
    icon: "outline-wave-audio",
    pressed: muted(),
    run: openSettings,
  }))
}

const main: Plugin.MainSetup = (ctx) => {
  const optionSound = soundOption(ctx.options)

  ctx.provide(KillSound, {
    muted: async () => isMuted(),
    toggle: async () => setMuted(!isMuted()),
    volume: async () => readVolume(),
    setVolume: async (value) => writeVolume(value),
    sound: async () => resolveSound(optionSound),
    sounds: async () => listSounds(optionSound),
    setSound: async (value) => {
      const path = value.trim()
      if (!path || !statSync(path, { throwIfNoEntry: false })?.isFile()) {
        throw new Error("Unknown sound")
      }
      return writeSelectedSound(path)
    },
    preview: async () => {
      play({ force: true, sound: optionSound })
      return true
    },
  })
}

export default Plugin.define({ ...definition, setup, main })
