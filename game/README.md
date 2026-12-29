# Agentholm: the Play mode

The second gate on the [start screen](../README.md#quick-start). Instead of opening Claude Code in a terminal, you walk into an encampment as a knight. Every task you give becomes a quest with its own hero, and the heroes do real work in your repositories.

The interface comes in English and Polish. It follows the language of your browser. To change it, press `Esc` and open "Sound and text". `AGENTHOLM_LANG=en` or `pl` sets the language of the terminal messages and of the demo's story.

![A report open as a scroll while Claude asks to edit a file](../docs/media/en/game.jpg)

## Run it

You need Node.js 22.18 or newer and a working Claude Code login or `ANTHROPIC_API_KEY`.

```bash
npm install                                   # in the repository root: the scene, three.js, Vite
npm install --prefix game                     # about 400 MB with the bundled Claude Code
npm install --prefix game --omit=optional     # or about 80 MB, using the Claude Code you already have
npm run build && npm run build --prefix game

npm start                      # choose Play, then a project or the demo
npm start -- play ~/my-project # or skip the start screen
npm run demo --prefix game     # only the demo: runs nothing, uses no tokens
```

`npm start -- play` also takes `--resume <session id>` (also for a session started in the terminal), `--port` and `--no-open`.

The game always starts on port 4060 and the demo on 4061, because the browser keeps your view, sound, text size and graphics separately for each port. `AGENTHOLM_GAME_PORT=4070` moves them to 4070 and 4071. When the port is taken, the game takes a free one and that time starts with the default settings.

One game runs at a time. When you start a second one with another folder, it opens a quest there in the game that is already running. Quests, conversations and your hero come back after a restart. They are saved in `~/.agentholm`, or in `AGENTHOLM_HOME`. Claude Code deletes conversations that were not used for 30 days, unless you change that in its settings. Such a quest starts a new conversation in the same folder and tells you so.

## Quests

A quest is one Claude Code session in one folder. You can run many at once, in different repositories or in different worktrees of the same one.

1. Press `B` at any time and choose a project. The list comes from your earlier Claude Code sessions, and you can type any path.
2. Choose where to work: the main folder, an existing worktree, or a **new worktree** from a branch you pick. You can also continue an earlier conversation.
3. Write the task and choose the model, the effort level and when Claude asks for approval. All three hold from the first word of the task. The board offers what you chose last time. It knows the list of models once the first quest has started; until then there is only "default", which means your Claude Code settings.
4. Set out. The hero walks to the place that fits its tool: the tower for reading, the forge for editing, the arena for commands, the portal for subagents.
5. The hero comes to you with a scroll when it is done, also with the commands it left in the background, or runs to you when it needs a decision.
6. Finish the quest at the portal or from the conversation. The game shows what is not committed and can remove the worktree. The branch and its commits stay.

You can change the model and the permission mode later, above the conversation. The effort level in force is shown there and in the prompt field; `/effort` changes it. The memory gauge there and the thin line on the quest card move with every answer: the fuller the memory, the more each step costs, and `/compact` shortens it.

## Keys

| Key | What it does |
|---|---|
| `Enter` | write to the chosen quest; `Tab` changes the addressee, `@` finds files and subagents, `/` lists commands, `Ctrl+V` pastes up to 8 images and makes big ones smaller |
| `1`-`9` | go to a quest |
| `Q` | go to the next quest that waits for you |
| `B` | quest board: a new quest |
| `R` | the newest scroll, or the conversation |
| `G` | changes in files |
| `T` / `N` | allow / deny the request on screen |
| `P` | interrupt Claude |
| `L` | go on after a stop at your plan limit |
| `WASD`, `Shift` | walk, dodge |
| `↑` `↓`, `←` `→` | walk forward or back, turn the knight and the view; `Shift` with a side arrow dodges to that side |
| `E` or a click | talk to someone or use what is next to you |
| Mouse | drag to turn the camera, wheel to zoom |
| `V` | next view: from above, from behind the knight, first person |
| `X`, `Space`, `F` | arena: start, sword, whirl |
| `C`, `M`, `Esc` | character sheet, mute, close or open the menu |

`Esc`, then "Leave to the start menu" goes back to the start screen, where you can pick another project, the demo or the viewer. Your quests keep running in the meantime. The button is there only when you came in through the start screen (`npm start`).

Walking is never required. Every place in the encampment has a key.

### Three views

`V` goes through them in turn. You can also pick one in the menu under "Controls", next to the mouse sensitivity. The game remembers your choice.

- **From above** you see most of the encampment, and a click on the ground walks there.
- **From behind the knight** the camera follows his back, like in the Gothic games. It moves away and higher in a fight, and the wheel sets the distance. Walls, leaves and creatures that get between you and the knight turn see-through.
- **First person** looks through his helmet.

![A fight from behind the knight: he strikes a gargoyle while a wraith, a cerberus and a skeleton close in](../docs/media/en/third-person.jpg)

![A fight in first person: a three-headed cerberus right in front of the knight](../docs/media/en/first-person.jpg)

The two close views share their controls:

- **The mouse turns the knight** and `WASD` walks where he looks. A click strikes. Outside the arena it talks to whoever is in front of him.
- **The keyboard alone is enough.** `←` and `→` turn him, `Space` strikes and `E` talks. In first person your eyes drop to a close enemy by themselves, because no key looks down.
- **The cursor comes back by itself** when you write, read or decide about a request, and the mouse turns the knight again afterwards. `Esc` frees it at any time, and a click on the scene takes it back.
- **In the arena, arrows around the middle of the screen** show where unseen enemies are. An arrow turns red when that enemy is about to strike.

## Levels, relics and the arena

Experience comes only from finished work that the game can see in Claude Code's own output:

| Work | Experience |
|---|---|
| Pull request opened | 120 |
| Quest finished | 60, plus a relic |
| Failing tests pass again | 45 |
| Commit | 40 |
| Tests pass after changes | 25 |
| Goal from the to-do list done | 10 |

- **Levels** give talent points. Talents only help in the arena and never change how the agents work.
- **Relics** change how your knight looks. The more finished work in a quest, the rarer the relic.
- **The encampment grows.** Commits improve the forge, green tests the arena, pull requests the portal, goals the tower and finished quests the tavern.
- **Failing tests bring a storm** and a few imps. Both leave when the tests pass.
- **The arena** gives no experience. It is there for the minutes when agents work, and it pauses when one of them needs you.

## Which Claude Code

`Esc`, then "Claude Code" in the menu:

- **Installed on this computer** (default): the same program as in your terminal. It updates itself, independently of the game.
- **Bundled**: the version that came with the Agent SDK. It changes only when you update the game.

Both use the same login, settings and conversations. If the chosen one does not start, the game tries the other and tells you why.

## Stop at a share of your plan

In the same tab, "Stop at" sets a share of the Claude plan, for the five-hour window and for the week. When the use reaches it, all quests stop as with `P`, also with no browser tab open, and nothing starts until the window renews. `L` or "Go on anyway" lifts the stop until then. The use counts the whole account, also work in the terminal. Background commands keep running, because they use no tokens. The demo has made-up numbers to try it with.

Quests that the stop interrupted go on by themselves about half a minute after the window renews, as long as the game is running. With no share chosen, the same happens when Claude refuses to work because the plan is used up. Turn off "Go on after it renews" and they wait for your prompt instead.

## Long work on a Mac

A Mac on battery falls asleep soon after its screen turns off, and that would pause your quests. So the game keeps it awake while a quest works, and while quests wait up to five hours for the limit to renew before they go on by themselves. The rest of the time the Mac sleeps as usual: also when every working quest waits for your approval, and when a background command has run for more than an hour after the last answer.

The screen may still turn off, and closing the lid still puts the Mac to sleep. You can turn this off with "Keep the Mac awake" in the same tab. It uses the system's own `caffeinate` and works only on macOS.

## Graphics

`Esc`, then "Graphics". Automatic quality starts from what your graphics card reports and goes down a level when the computer cannot keep up. You can also pick low, medium, high or ultra, or set these separately: scene resolution, edge smoothing, sun and fire shadows, fog, grass, textures, contact shadows, lens effects, a frame limit and the time of day. "Shakes and flashes" turns off camera shake and lightning flashes.

On a MacBook Pro with M4 Pro, in a 1512 × 900 window, low, medium and high keep 60 frames per second even in a fight, and ultra gives about 48. Drawing one frame takes about 5, 9, 12 and 22 ms. When nothing happens, the scene is drawn less often.

## Security

Whoever can write to this server can run commands on your computer. So it listens on `127.0.0.1` only, checks `Host` and `Origin`, and requires a random token that is new on every start. The token is in the link after `#`: do not share it. The start screen is protected the same way, because it can start the game. Agent output is sanitised before it is shown, and images from the network are blocked.

Your permission settings, `CLAUDE.md`, skills and hooks work as in the terminal. "Always allow" shows exactly which rule it will add and where. The mode without any questions is left out on purpose.

## How it fits together

```
server.ts            starts the game, or hands the folder to one that is running
server/guild.ts      all quests: opening, resuming, finishing, experience
server/session.ts    one conversation through the Claude Agent SDK
server/world.ts      its messages → characters, scrolls, requests
server/deeds.ts      what counts as finished work
server/lands.ts      repositories, worktrees, changes in files
server/allowance.ts  when the use of the plan stops the work
server/awake.ts      keeps the Mac awake
server/engine.ts     installed or bundled Claude Code
server/app.ts        the page and the WebSocket
shared/rpg.ts        experience, talents, relics, growth of the encampment
src/battle.ts        arena rules, without graphics
src/trial.ts         the arena on screen
src/view.ts          the camera behind the knight and in his helmet
src/ui/              conversation, board, requests, character sheet, settings
```

The scene comes from [`../src/world`](../src/world) and is shared with the Watch mode.

```bash
npm test --prefix game          # logic, sessions, git, access to the server
npm run test:e2e --prefix game  # the built game in a real browser (needs Google Chrome)
```

[Where the project is going](../docs/direction.md)
