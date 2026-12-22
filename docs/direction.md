# Where Agentholm is going

[Polska wersja](direction.pl.md)

Agentholm is **one settlement with two modes**. You choose on the start screen:

| | Watch | Play ([`game/`](../game/README.md)) |
|---|---|---|
| For | seeing at a glance what your agents do | working from the settlement instead of a terminal |
| What it does | shows sessions started anywhere | runs Claude Code itself |
| How it gets data | hooks, one way | Claude Agent SDK, both ways |
| Status | works, stays passive and light | proof of concept |

It started as something to look at, and that mode stays. Play is where the project grows: instead of switching between terminal tabs to read what each agent wrote, you walk around one settlement, give tasks, read reports and answer requests there.

## One project or two?

**Decision (December 2026): one project, one name, two modes.** Both modes share the buildings, the creatures and the way they move, so two repositories would mean fixing everything twice. Under the hood they stay apart: Watch has its own server that cannot start an agent, and the dependencies of Play are installed only on request.

A separate repository makes sense if a game appears for people who do not use Claude Code.

## What decides whether Play stays

One question: after a week, do you still open it for real work? Three rules follow from it.

- **Walking is never a toll.** Everything has a keyboard shortcut.
- **Reading comes first.** Most of the work is reading answers and diffs, so that panel matters more than the graphics.
- **No points for prompts or tokens.** If the game ever rewards anything, it will be finished work, such as passing tests.

## Next steps

1. Use the proof of concept on a real project and note every return to the terminal.
2. Measure memory and GPU use, then draw fewer frames when nothing happens.
3. If it is used daily, try it as a desktop app in Tauri.
4. Later: sessions from your terminals as guests in the game, so both modes meet in one settlement; several projects in one settlement, `@file` completion, pasting images, a list of slash commands.

## Browser, Tauri or Bevy?

**Decision (December 2026): stay in the browser for now. If the game proves itself, wrap it in Tauri. Do not rewrite it in Bevy.**

The question was whether a native app, perhaps in Rust, would be lighter. Mostly it would not:

- **Disk.** The game's dependencies take about 420 MB, of which about 340 MB is the Claude Code program bundled with the SDK. The language of the game does not change that. Using the Claude Code you already have installed might.
- **GPU and battery.** We expect the main cost to be drawing a scene with shadows and bloom all the time. Drawing less often should help more than another language. This is not measured yet.
- **The SDK.** The official Claude Agent SDK is for TypeScript and Python. In Rust we would have to speak Claude Code's protocol ourselves and follow its changes.

| Option | What we gain | What it costs |
|---|---|---|
| Browser (now) | works today, best text handling, easy to change | a tab among other tabs |
| Browser window without tabs | looks like a separate app | one start option |
| **Tauri** (next, if the game is used) | Dock icon, global shortcut, notifications, small program with a Rust core | on macOS the 3D scene runs in Safari's engine and must be tested there; the Node server stays as a helper process |
| Electron | the same, with Chrome's engine | much heavier, it ships a whole browser |
| Bevy (Rust) | full control over graphics | the scene and the whole interface from scratch |

Text is what rules Bevy out. Markdown, coloured code, diffs, selecting and copying, and a comfortable prompt box come almost for free in a browser. In Bevy we would build them ourselves, and they are exactly what decides whether the game can replace a terminal.

**What would change this decision**

- To Tauri sooner: the browser tab gets in the way of daily work.
- To Electron: the scene is not smooth in Safari's engine.
- To Bevy: the goal becomes a full game, for example on Steam, rather than a tool for work.
