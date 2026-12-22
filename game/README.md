# Agentholm: the Play mode

A proof of concept of the second gate on the [start screen](../README.md#watch-or-play). Instead of opening Claude Code in a terminal, you open a settlement: you are the knight, Claude is the mage at your side, and the subagents defined in your repository live by the campfire. They do real work in your project.

The interface is in Polish.

## Run it

You need Node.js 22.18 or newer and a working Claude Code login or `ANTHROPIC_API_KEY`.

```bash
npm install                    # in the repository root: the scene, three.js, Vite
npm install --prefix game      # Claude Agent SDK, about 400 MB with its bundled Claude Code
npm run build && npm run build --prefix game

npm start                      # choose Graj (play), then a project or the demo
npm start -- play ~/my-project # or skip the start screen
npm run demo --prefix game     # only the demo: runs nothing, uses no tokens
```

Each project you choose on the start screen gets its own game, so two can run in two tabs. `npm start -- play` also takes options: `--resume <session id>` (also for sessions started in the terminal), `--model`, `--port` (4060 by default), `--no-open`.

## Play

| Key | What it does |
|---|---|
| `WASD` or arrows, mouse | walk, turn the camera |
| `Enter` | prompt Claude; `Tab` changes the addressee |
| `E` | talk to the nearest character, or take the scroll it carries |
| `1`-`9` | give a task to a resident without walking there |
| `R` | newest unread scroll, or the conversation |
| `T` / `N` | allow / deny the request on screen |
| `P` | interrupt Claude |
| `Esc` | close |

- **Residents** are the agents in `.claude/agents` of the project and of your Claude config folder. Without any, the built-in Explore, Plan and general-purpose move in. Every other subagent comes through the portal and leaves when it is done.
- **A task for a resident goes through Claude**, who calls the subagent. It therefore lands in the main conversation too.
- **Permissions work as in Claude Code.** Your settings, `CLAUDE.md`, skills and hooks are loaded. "Always allow" shows exactly which rule it will add and where.

## Security

Whoever can write to this server can run commands on your computer. So it listens on `127.0.0.1` only, checks `Host` and `Origin`, and requires a random token that is new on every start. The token is in the link after `#`: do not share it. The start screen is protected the same way, because it can start the game. Agent output is sanitised before it is shown, and images from the network are blocked.

## Not there yet

One project and one main conversation at a time. No image pasting, no `@file` completion, no list of slash commands (typing one, such as `/compact`, works). See [where the project is going](../docs/direction.md).

## How it fits together

`server/session.ts` talks to the Claude Agent SDK, `server/world.ts` turns its messages into characters, scrolls and requests, and `server/app.ts` serves the page and the WebSocket. The browser part in `src/` reuses the scene from `../src/world`.

```bash
npm test --prefix game          # logic, session, server access, diff
npm run test:e2e --prefix game  # the built game in a real browser (needs Google Chrome)
```
