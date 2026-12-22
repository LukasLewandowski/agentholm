# Agentholm

[Polska wersja](README.pl.md)

Your Claude Code sessions and subagents, live, as creatures in a dark-fantasy 3D settlement. See at a glance who is reading, who is writing code, who is running commands, and who is waiting for your approval.

**One settlement, two modes.** Watch the sessions you run in your terminals, or [play](#watch-or-play): walk in as a knight and work with Claude Code from there.

[![Seven heroes around a campfire, a demon and an archangel in the middle](docs/media/hero.jpg)](https://lukaslewandowski.github.io/agentholm/)

**[See the full preview with video](https://lukaslewandowski.github.io/agentholm/)** · [Quick start](#quick-start) · [Connect Claude Code](#connect-claude-code) · [Watch or play](#watch-or-play)

The look is inspired by Heroes of Might and Magic III and Disciples II. Every model is drawn procedurally in Three.js, so there are no assets to download. Everything runs on your machine.

![Demo: heroes leave the portal, work, summon subagents and ask for approval](docs/media/demo.gif)

Clips from the built-in demo. [Watch the whole 72-second video](https://lukaslewandowski.github.io/agentholm/#film).

## Watch or play

`npm start` opens the settlement with two gates.

![The start screen: the settlement at night with two gates, Watch and Play](docs/media/start.jpg)

- **Watch** (*Oglądaj*) shows the sessions you run in your terminals. It never starts or controls an agent.
- **Play** (*Graj*) is for working from the settlement instead of a terminal. You walk around, give tasks to Claude and your subagents, read their reports as scrolls and answer permission requests.

![A subagent's report open as a scroll while Claude asks to edit a file](docs/media/game.jpg)

Play is a proof of concept. It has its own dependencies (over 400 MB), so watching stays light and you install it only if you want it:

```bash
npm install --prefix game && npm run build --prefix game
npm start                       # choose Play, then your project or the demo
npm start -- play ~/my-project  # or walk straight in
```

The demo has a scripted agent: it runs nothing and uses no tokens. Read [how to play](game/README.md) and [where the project is going](docs/direction.md), including why it stays in the browser for now and does not move to Tauri or Bevy yet.

## The tool picks the place

A Claude Code hook reports the tool name, and the creature walks to where that kind of work is done.

<table>
  <tr>
    <td width="33%" valign="top"><img src="docs/media/wieza.gif" alt="Mage Tower"><br><b>Mage Tower</b><br>Reading and searching: <code>Read</code>, <code>Grep</code>, <code>Glob</code>, <code>WebSearch</code>, <code>WebFetch</code>, and unknown tools such as MCP</td>
    <td width="33%" valign="top"><img src="docs/media/kuznia.gif" alt="Forge"><br><b>Forge</b><br>Changing files: <code>Edit</code>, <code>Write</code>, <code>MultiEdit</code>, <code>NotebookEdit</code></td>
    <td width="33%" valign="top"><img src="docs/media/arena.gif" alt="Arena"><br><b>Arena</b><br>Commands: <code>Bash</code></td>
  </tr>
  <tr>
    <td width="33%" valign="top"><img src="docs/media/portal.gif" alt="Summoning portal"><br><b>Summoning portal</b><br><code>Agent</code>: a hero summons a subagent, which leaves the same way</td>
    <td width="33%" valign="top"><img src="docs/media/wiwerna.gif" alt="Subagents at work"><br><b>Subagents at work</b><br>A summoned creature walks between buildings on its own, in the colour of its session</td>
    <td width="33%" valign="top"><img src="docs/media/ognisko.gif" alt="Tavern campfire"><br><b>Tavern campfire</b><br><code>Stop</code>, <code>Notification</code>, or 30 seconds without events, unless a tool is running</td>
  </tr>
</table>

## An exclamation mark means an agent needs you

It appears on a permission request, a question, or a notification that waits for your answer. The reminder Claude Code sends a minute after every finished turn does not count. The same agent is highlighted in the panel together with the request, here `git push --force`. The panel also shows every agent's state, its last tool and a short event log.

![The whole settlement with the panel: the Knight is waiting for approval](docs/media/panel.jpg)

## Bestiary

**Colour is the session.** The cape, the ring on the ground and the portrait frame share one colour between a hero and all of its subagents. **Species is the role.** Main sessions are heroes, picked at random for each new session. Subagents are summoned creatures.

<table>
  <tr>
    <td width="50%" align="center"><img src="docs/media/archaniol.gif" alt="Archangel in the arena"><br><b>Archangel in the arena</b></td>
    <td width="50%" align="center"><img src="docs/media/demon.gif" alt="Demon in the forge"><br><b>Demon in the forge</b></td>
  </tr>
</table>

### Heroes: main sessions

<table>
  <tr>
    <td align="center"><img src="docs/media/demon.jpg" width="190" alt="Demon"><br><b>Demon</b></td>
    <td align="center"><img src="docs/media/archangel.jpg" width="190" alt="Archangel"><br><b>Archangel</b></td>
    <td align="center"><img src="docs/media/mage.jpg" width="190" alt="Mage"><br><b>Mage</b></td>
    <td align="center"><img src="docs/media/smith.jpg" width="190" alt="Smith"><br><b>Smith</b></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/media/knight.jpg" width="190" alt="Knight"><br><b>Knight</b></td>
    <td align="center"><img src="docs/media/minotaur.jpg" width="190" alt="Minotaur"><br><b>Minotaur</b></td>
    <td align="center"><img src="docs/media/lich.jpg" width="190" alt="Lich"><br><b>Lich</b></td>
  </tr>
</table>

### Summoned creatures: subagents

<table>
  <tr>
    <td align="center"><img src="docs/media/eye.jpg" width="190" alt="Eye of the Abyss"><br><b>Eye of the Abyss</b><br><sub>Explore</sub></td>
    <td align="center"><img src="docs/media/treant.jpg" width="190" alt="Treant"><br><b>Treant</b><br><sub>Plan</sub></td>
    <td align="center"><img src="docs/media/golem.jpg" width="190" alt="Golem"><br><b>Golem</b><br><sub>general-purpose</sub></td>
    <td align="center"><img src="docs/media/dragon.jpg" width="190" alt="Wyvern"><br><b>Wyvern</b><br><sub>other types</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/media/skeleton.jpg" width="190" alt="Skeleton"><br><b>Skeleton</b><br><sub>other types</sub></td>
    <td align="center"><img src="docs/media/imp.jpg" width="190" alt="Gargoyle"><br><b>Gargoyle</b><br><sub>other types</sub></td>
    <td align="center"><img src="docs/media/hound.jpg" width="190" alt="Cerberus"><br><b>Cerberus</b><br><sub>other types</sub></td>
    <td align="center"><img src="docs/media/wraith.jpg" width="190" alt="Wraith"><br><b>Wraith</b><br><sub>other types</sub></td>
  </tr>
</table>

## Quick start

You need Node.js 22.18 or newer.

```bash
git clone https://github.com/LukasLewandowski/agentholm.git
cd agentholm
npm install
npm run build
npm start
```

The start screen opens by itself on macOS. Elsewhere open the printed link. Choose **Oglądaj** (watch) and click **Symuluj ruch** (simulate activity). The in-app interface is in Polish for now.

| Command | What it does |
|---|---|
| `npm start` | start screen (4042) and the viewer (4040), which listens for hooks right away |
| `npm start -- watch` | the viewer only |
| `npm start -- play <folder>` | the game only, in the given project |
| `npm run dev` | for work on the viewer: event server (4040) and the Vite frontend (4041) |
| `npm run build` | type check and frontend build into `dist/` |
| `npm run hooks` | writes `claude-settings.local.json` with hooks for your machine |
| `npm run lint` | oxlint for the viewer and the game |
| `npm test` | logic, server, hook, creature and movement tests |
| `npm run test:e2e` | the built app in a real browser (needs Google Chrome) |

Add `--no-open` to any `npm start` to keep the browser closed.

## Try it without Claude Code

```bash
# Demo: Mage, Smith, Knight and two summoned creatures (about a minute)
curl -X POST localhost:4040/demo

# Your own agent walks to the forge
curl -X POST localhost:4040/event -d '{"session_id":"test","hook_event_name":"PreToolUse","tool_name":"Edit"}'

# Permission request: an exclamation mark above the head
curl -X POST localhost:4040/event -d '{"session_id":"test","hook_event_name":"PermissionRequest","tool_name":"Bash","message":"May I delete dist?"}'

# A subagent leaves the portal and walks to the tower
curl -X POST localhost:4040/event -d '{"session_id":"test","agent_id":"a1","agent_type":"Explore","hook_event_name":"PreToolUse","tool_name":"Grep"}'

# End of the subagent and of the whole session
curl -X POST localhost:4040/event -d '{"session_id":"test","agent_id":"a1","hook_event_name":"SubagentStop"}'
curl -X POST localhost:4040/event -d '{"session_id":"test","hook_event_name":"SessionEnd"}'

# Current state
curl localhost:4040/state
```

## Connect Claude Code

Generate the settings, then try them on a single session. Your own settings stay untouched:

```bash
npm run hooks
claude --settings ./claude-settings.local.json
```

To keep it, move the `hooks` key from that file into `~/.claude/settings.json`, or into `$CLAUDE_CONFIG_DIR/settings.json` if you use that variable.

The default is the full set. `npm run hooks -- --basic` writes only the six basic hooks: `SessionStart`, `PreToolUse`, `PostToolUse`, `PermissionRequest`, `SubagentStop` and `Stop`. Without `Notification` you get no exclamation mark for notifications, and without `SessionEnd` a closed session sits by the fire for another 30 minutes. Without `Interrupt`, a tool you stopped with Esc can look busy for up to 10 minutes. The templates are `claude-settings-snippet.json` and `claude-settings-snippet.full.json`.

`hooks/send-event.sh` stays out of the way: it waits one second at most, prints nothing and always exits with 0, even when the server is down. If you move the project, run `npm run hooks` again.

## Good to know

- **Very long commands look like rest.** Hooks are silent while a tool is running, so after 10 minutes the agent goes back to the fire, unless its subagents are still around. The threshold is `callTimeoutMs` in `server/registry.ts`.
- **The exclamation mark lingers.** Claude Code does not report the approval itself, so the mark goes out when the approved tool finishes. An unanswered request waits for 12 hours.
- **Your data stays local.** The viewer's server listens on `127.0.0.1` only and rejects requests from other sites. It keeps the tool name and a short description in memory (file name, command description, or the command itself when it needs approval), never file contents or prompts.
- **Port 4040 is taken?** ngrok often uses it. Set `AGENTHOLM_PORT=4050` for the server and `AGENTHOLM_URL=http://localhost:4050` for the hooks.

## Your own .glb models

Drop files into `public/models/` and list them in `manifest.json`. The code stays the same. Details (in Polish): [public/models/README.md](public/models/README.md). The tool map lives in `shared/tools.ts`.

## Structure

```
start.ts                npm start: the start screen and both modes
server.ts               starts the viewer's server
server/registry.ts      hook events → agent state (all the logic)
server/app.ts           HTTP, WebSocket, static files
server/demo.ts          demo script
server/launcher.ts      start screen server
shared/                 shared types and the tool map
src/world/places/       buildings
src/world/creatures/    creatures and their animations
src/world/models.ts     swapping in .glb models
src/world/figure.ts     movement: walking, working, leaving
src/hud.ts              panel with the roster and the log
src/start/              start screen
hooks/send-event.sh     Claude Code hook
game/                   the game: work with Claude Code from the settlement
docs/                   the preview page
docs/direction.md       where the project is going and why
```

## License

[MIT](LICENSE). The Grenze and Grenze Gotisch fonts are under the [SIL Open Font License](docs/fonts/LICENSE). This is a fan-made project, not affiliated with Anthropic, Ubisoft or the makers of Disciples, and it uses no assets from those games.
