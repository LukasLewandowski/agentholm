# Agentholm

[Polska wersja](README.pl.md)

> [!WARNING]
> **Experimental, work in progress.** Agentholm is still being built and has not been thoroughly tested. Expect bugs and breaking changes, and don't treat it as a finished tool yet.

**A dark-fantasy RPG for working with Claude Code.** You walk around a 3D encampment as a knight and send your agents on quests: real tasks in your own repositories, several at once. They come back with reports and diffs, ask for your approval when they need it, and finished work earns you levels, talents and relics.

Prefer to stay in the terminal? [Watch mode](#watch-mode) shows the sessions you run there as creatures in the same encampment.

[![Seven heroes around a campfire, a demon and an archangel in the middle](docs/media/hero.jpg)](https://lukaslewandowski.github.io/agentholm/)

**[See the full preview with video](https://lukaslewandowski.github.io/agentholm/)** · [Quick start](#quick-start) · [How to play](game/README.md) · [Watch mode](#watch-mode) · [Buy me a coffee](https://buymeacoffee.com/lukaszl)

The look is inspired by Heroes of Might and Magic III and Disciples II. Every model is drawn procedurally in Three.js, so there are no assets to download. Everything runs on your machine.

## The game

![Walking through the encampment, giving a task, allowing an edit, levelling up and fighting in the arena](docs/media/en/demo.webp)

Clips from the built-in demo. [Watch the whole video](https://lukaslewandowski.github.io/agentholm/#film).

- **Several tasks at once.** Every quest is a separate Claude Code session in its own repository or git worktree. The game can create the worktree from a branch you choose and remove it when you finish. `1`-`9` switch between quests, and `Q` takes you to the next one that waits for you.
- **Reading and deciding in one place.** Reports open as scrolls, changes as coloured diffs, and permission requests show exactly what will happen. Prompts take `@files`, `/commands` and pasted images.
- **An RPG that rewards finished work.** Passing tests, commits, pull requests and finished quests give you experience, levels, talents and relics, and the encampment grows with them. Prompts and tokens give nothing. When tests fail, a storm gathers until they pass again.
- **An arena for the wait.** Fight waves of creatures while your agents work. The fight pauses when one of them needs an answer.
- **Three views.** From above, from behind the knight like in the Gothic games, or through his helmet. `V` switches between them, and the keyboard alone is enough to play.
- **Your Claude Code or the bundled one.** By default the game runs the Claude Code installed on your computer, so its updates arrive on their own. You can switch in the settings.
- **A stop before the plan runs out.** Choose a share of your Claude plan, for example 80%, and all quests stop there until the limit renews or you tell them to go on.
- **Long work without you.** The game keeps your Mac awake while quests work. When the plan limit renews, interrupted quests go on by themselves. You can turn off both.
- **Graphics that fit your computer.** Quality adjusts itself, or you pick one of four levels and set resolution, shadows, fog, grass and a frame limit separately.

![A subagent's report open as a scroll while Claude asks to edit a file](docs/media/en/game.jpg)

<table>
  <tr>
    <td width="50%" align="center"><img src="docs/media/en/fight.jpg" alt="The knight's sword and lightning hit two creatures at once in front of the campfire"><br><b>The arena</b></td>
    <td width="50%" align="center"><img src="docs/media/en/board.jpg" alt="The quest board: a project, a task and a new worktree"><br><b>A new quest in its own worktree</b></td>
  </tr>
  <tr>
    <td width="50%" align="center"><img src="docs/media/en/sheet.jpg" alt="The character sheet with talents and relics"><br><b>Talents and relics</b></td>
    <td width="50%" align="center"><img src="docs/media/en/settings.jpg" alt="The settings menu with quality levels and separate options"><br><b>Graphics settings</b></td>
  </tr>
</table>

Read [how to play](game/README.md) and [where the project is going](docs/direction.md), including why it stays in the browser for now and does not move to Tauri or Bevy yet.

## Quick start

### Let Claude Code set it up

Open Claude Code in any folder and paste this prompt (the copy button is in the corner of the box). It installs and checks everything, adds an `agentholm` command and tells you when you can play.

```text
Set up Agentholm on this computer for me and tell me when it is ready to use.
Repository: https://github.com/LukasLewandowski/agentholm

1. Check that git and Node.js 22.18 or newer are available. If something is missing or too old, tell me how you want to install it and wait for my OK.
2. Clone the repository to ~/agentholm. If that folder already holds Agentholm, update it with "git pull --ff-only". If it holds anything else, ask me for another place.
3. In that folder run:
   npm ci && npm run build
   npm ci --prefix game --omit=optional && npm run build --prefix game
   The --omit=optional flag skips the bundled Claude Code, because the game will use the one I already have. If "claude --version" does not work in my terminal, leave the flag out.
4. Add an "agentholm" command to the startup file of my shell (for example ~/.zshrc or ~/.bashrc), using the real path:
   alias agentholm='npm start --prefix "/full/path/to/agentholm" --'
   In another shell, such as PowerShell or fish, add a function that does the same and passes its arguments on. If "agentholm" is already defined, update it instead of adding a second one.
5. Check it: load the startup file in a new shell, run "agentholm --no-open" in the background and make sure that the http://localhost address it prints answers. Then stop only what you started. If Agentholm was already running, leave it alone.
6. Tell me it is ready, in the language I write in. Say where it is installed, that I should open a new terminal and type "agentholm", and that "agentholm play <folder>" goes straight to a project. Suggest the demo first: it uses no tokens.

Do not use sudo, change my Claude Code settings or add hooks without asking me. If a step fails, show me the error and what you suggest.
```

### Set it up yourself

You need Node.js 22.18 or newer.

```bash
git clone https://github.com/LukasLewandowski/agentholm.git
cd agentholm
npm install && npm run build
npm install --prefix game && npm run build --prefix game
npm start
```

The start screen opens by itself on macOS. Elsewhere open the printed link. Choose **Play**, then **Demo first** or a project of your own. The demo has scripted agents: it runs nothing and uses no tokens. Real quests use your Claude Code login or `ANTHROPIC_API_KEY`.

The interface comes in English and Polish. It follows the language of your browser, and you can switch it on the start screen, in the game's menu under "Sound and text", or in the Watch mode panel.

![The start screen: the encampment at night with two gates, Watch and Play](docs/media/en/start.jpg)

- **The game's own packages take about 400 MB**, most of it the bundled Claude Code. If you already have Claude Code installed, `npm install --prefix game --omit=optional` leaves it out and needs about 80 MB.
- **Only want to watch?** Skip the line with `--prefix game` and choose **Watch** on the start screen.

| Command | What it does |
|---|---|
| `npm start` | start screen (4042) and the viewer (4040), which listens for hooks right away; the game you choose there runs on 4060, the demo on 4061 |
| `npm start -- play <folder>` | the game only, in the given project |
| `npm run demo --prefix game` | the game's demo, without the start screen |
| `npm start -- watch` | the viewer only |
| `npm run dev` | for work on the viewer: event server (4040) and the Vite frontend (4041) |
| `npm run build` | type check and frontend build into `dist/` |
| `npm run hooks` | writes `claude-settings.local.json` with hooks for your machine |
| `npm run lint` | oxlint for the viewer and the game |
| `npm test` | logic, server, hook, creature and movement tests |
| `npm run test:e2e` | the built app in a real browser (needs Google Chrome) |

`build`, `test` and `test:e2e` cover the start screen and the viewer. Add `--prefix game` to do the same for the game. Add `--no-open` to any `npm start` to keep the browser closed.

<details>
<summary><b>Optional: a work and a personal Claude Code on one computer</b></summary>

Claude Code keeps its login, settings and conversations in `~/.claude`, or in the folder named by `CLAUDE_CONFIG_DIR`. A second folder gives you a second, separate account, and the game uses the one it was started with. In this example the work account stays in `~/.claude` and the personal one lives in `~/.claude-private`.

1. Add two aliases to `~/.zshrc` or `~/.bashrc`, with your own path to Agentholm, and open a new terminal:

   ```bash
   alias claude-private='CLAUDE_CONFIG_DIR="$HOME/.claude-private" claude'
   alias agentholm='CLAUDE_CONFIG_DIR="$HOME/.claude-private" npm start --prefix "/path/to/agentholm" --'
   ```

2. Run `claude-private` once and log in with your personal account.
3. Start the game with `agentholm`, or go straight to a project with `agentholm play ~/my-project`. It works from any folder.

Good to know:

- **Plain `npm start` uses the default account.** Scripts do not see your `claude-private` alias, so the variable has to be set for the game itself.
- **Close the running game before you change accounts.** A second one only joins the first, together with its account.
- **Check `ANTHROPIC_API_KEY`.** If it is set in your terminal, Claude Code can use it instead of your login.
- **The save is shared.** Quests and your hero are in `~/.agentholm` whichever account you use. To play on both, give one of them its own folder with `AGENTHOLM_HOME`.
- **Watch mode needs hooks in the right folder.** Put them in `~/.claude-private/settings.json`, or try them on one session with `claude-private --settings ./claude-settings.local.json`. See [Connect Claude Code](#connect-claude-code).

</details>

## The tool picks the place

In both modes a creature walks to where its kind of work is done. The tool it uses decides.

<table>
  <tr>
    <td width="33%" valign="top"><img src="docs/media/wieza.webp" alt="Mage Tower"><br><b>Mage Tower</b><br>Reading and searching: <code>Read</code>, <code>Grep</code>, <code>Glob</code>, <code>WebSearch</code>, <code>WebFetch</code>, and unknown tools such as MCP</td>
    <td width="33%" valign="top"><img src="docs/media/kuznia.webp" alt="Forge"><br><b>Forge</b><br>Changing files: <code>Edit</code>, <code>Write</code>, <code>MultiEdit</code>, <code>NotebookEdit</code></td>
    <td width="33%" valign="top"><img src="docs/media/arena.webp" alt="Arena"><br><b>Arena</b><br>Commands: <code>Bash</code></td>
  </tr>
  <tr>
    <td width="33%" valign="top"><img src="docs/media/portal.webp" alt="Summoning portal"><br><b>Summoning portal</b><br><code>Agent</code>: a hero summons a subagent, which leaves the same way</td>
    <td width="33%" valign="top"><img src="docs/media/wiwerna.webp" alt="Subagents at work"><br><b>Subagents at work</b><br>A summoned creature walks between buildings on its own, in the colour of its session</td>
    <td width="33%" valign="top"><img src="docs/media/ognisko.webp" alt="Tavern campfire"><br><b>Tavern campfire</b><br>The work is done. In Watch mode also <code>Notification</code>, or 30 seconds without events, unless a tool is running</td>
  </tr>
</table>

## Bestiary

**Colour is the session.** The cape, the ring on the ground and the portrait frame share one colour between a hero and all of its subagents. **Species is the role.** Main sessions are heroes, picked at random for each new session. Subagents are summoned creatures. In the game the knight is you, and the other heroes lead your quests.

<table>
  <tr>
    <td width="50%" align="center"><img src="docs/media/archaniol.webp" alt="Archangel in the arena"><br><b>Archangel in the arena</b></td>
    <td width="50%" align="center"><img src="docs/media/demon.webp" alt="Demon in the forge"><br><b>Demon in the forge</b></td>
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

## Watch mode

**Watch** shows the Claude Code sessions you run in your terminals, live. You see at a glance who is reading, who is writing code, who is running commands, and who is waiting for your approval. It never starts or controls an agent.

To see it move right away, choose **Watch** on the start screen and click **Simulate activity**.

### An exclamation mark means an agent needs you

It appears on a permission request, a question, or a notification that waits for your answer. The reminder Claude Code sends a minute after every finished turn does not count. The same agent is highlighted in the panel together with the request, here `git push --force`. The panel also shows every agent's state, its last tool and a short event log.

![The whole encampment with the panel: the Knight is waiting for approval](docs/media/en/panel.jpg)

### Connect Claude Code

Generate the settings, then try them on a single session. Your own settings stay untouched:

```bash
npm run hooks
claude --settings ./claude-settings.local.json
```

To keep it, move the `hooks` key from that file into `~/.claude/settings.json`, or into `$CLAUDE_CONFIG_DIR/settings.json` if you use that variable.

The default is the full set. `npm run hooks -- --basic` writes only the six basic hooks: `SessionStart`, `PreToolUse`, `PostToolUse`, `PermissionRequest`, `SubagentStop` and `Stop`. Without `Notification` you get no exclamation mark for notifications, and without `SessionEnd` a closed session sits by the fire for another 30 minutes. Without `Interrupt`, a tool you stopped with Esc can look busy for up to 10 minutes. The templates are `claude-settings-snippet.json` and `claude-settings-snippet.full.json`.

`hooks/send-event.sh` stays out of the way: it waits one second at most, prints nothing and always exits with 0, even when the server is down. If you move the project, run `npm run hooks` again.

### Try it without Claude Code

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

### Good to know

- **Very long commands look like rest.** Hooks are silent while a tool is running, so after 10 minutes the agent goes back to the fire, unless its subagents are still around. The threshold is `callTimeoutMs` in `server/registry.ts`.
- **The exclamation mark lingers.** Claude Code does not report the approval itself, so the mark goes out when the approved tool finishes. An unanswered request waits for 12 hours.
- **Your data stays local.** The viewer's server listens on `127.0.0.1` only and rejects requests from other sites. It keeps the tool name and a short description in memory (file name, command description, or the command itself when it needs approval), never file contents or prompts.
- **Port 4040 is taken?** ngrok often uses it. Set `AGENTHOLM_PORT=4050` for the server and `AGENTHOLM_URL=http://localhost:4050` for the hooks.

## Your own .glb models

Drop files into `public/models/` and list them in `manifest.json`. The code stays the same. Details (in Polish): [public/models/README.md](public/models/README.md). The tool map lives in `shared/tools.ts`.

## Structure

```
start.ts                npm start: the start screen and both modes
game/                   the game: work with Claude Code from the encampment
server.ts               starts the viewer's server
server/registry.ts      hook events → agent state (all the logic)
server/app.ts           HTTP, WebSocket, static files
server/demo.ts          demo script
server/launcher.ts      start screen server
shared/                 shared types and the tool map
src/world/places/       buildings
src/world/creatures/    creatures and their animations
src/world/nature/       forest, grass, lake, tents
src/world/render/       light, fog, surfaces and quality levels
src/world/models.ts     swapping in .glb models
src/world/figure.ts     movement: walking, working, leaving
src/hud.ts              panel with the roster and the log
src/start/              start screen
hooks/send-event.sh     Claude Code hook
docs/                   the preview page
docs/direction.md       where the project is going and why
```

## Support the project

Agentholm is free, its source code is public, and it is built after hours. If it makes your work more fun, you can buy me a coffee.

[![Buy me a coffee and keep the campfire burning](docs/media/coffee.svg)](https://buymeacoffee.com/lukaszl)

## License

[PolyForm Shield 1.0.0](LICENSE). You can use, change and share Agentholm for free, also at work, but not to provide a product that competes with it. The license file has the exact terms. Versions up to commit `36d69c1` were released under the MIT license and stay under it.

The Grenze and Grenze Gotisch fonts are under the [SIL Open Font License](docs/fonts/LICENSE). This is a fan-made project, not affiliated with Anthropic, Ubisoft or the makers of Disciples, and it uses no assets from those games.
