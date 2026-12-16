/**
 * Kill-sound plugin: plays the Battlefield 1 body-kill sound when a session
 * finishes a turn.
 *
 * Turn end is detected from `session.step.ended` with a "stop"-like finish
 * reason. A multi-step turn ends its intermediate steps with "tool-calls", so
 * only the final step fires. `session.idle`, `session.status` idle and
 * `session.execution.*` are watched too, in case a build reports the end that
 * way instead. Everything is deduplicated through one shared lock, so a burst
 * of events (and the one plugin instance per open location) plays one stab.
 *
 * The sound, selected sound, mute flag, volume and player live in
 * ./src/audio.ts. The desktop GUI part (./src/gui.tsx) opens a dialog from the
 * titlebar pill to pick the sound, set the volume and toggle mute. A `sound`
 * option in opencode.json(c) sets the default sound path.
 */

import { Plugin } from "@opencode/plugin"
import { play, soundOption } from "./src/audio.js"

const FINISHED = new Set(["stop", "length"])

function isTurnEnd(event: { type: string; data?: unknown }): boolean {
  const data = event.data as
    | { finish?: string; status?: { type?: string } }
    | undefined

  if (event.type === "session.step.ended") {
    return !!data?.finish && FINISHED.has(data.finish)
  }

  if (event.type === "session.idle") return true
  if (event.type === "session.status" && data?.status?.type === "idle") return true

  return (
    event.type === "session.execution.succeeded" ||
    event.type === "session.execution.failed" ||
    event.type === "session.execution.interrupted"
  )
}

export default Plugin.define({
  id: "kill-sound",

  async setup(ctx) {
    const controller = new AbortController()
    const optionSound = soundOption(ctx.options)

    void (async () => {
      for await (const event of ctx.event.subscribe({ signal: controller.signal })) {
        if (isTurnEnd(event)) play({ sound: optionSound })
      }
    })().catch(() => {
      // The stream ends when the plugin unloads.
    })

    return () => controller.abort()
  },
})
