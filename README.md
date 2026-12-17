# Spike Scout overlay

A desktop overlay for VALORANT that scouts your lobby, in the spirit of Porofessor. At agent select it shows your team; once the match loads it shows all ten players:

- rank, RR and peak rank, act win rate and games played
- K/D, headshot %, damage per round from their last 5 competitive games
- agent pool and last 5 results (map, score, KDA, RR)
- parties in the lobby
- tags: smurf suspect, win/loss streak, one-trick, headshot machine, above lobby rank, veteran
- an estimated win chance for your team, and the biggest threat

It adapts to the game mode:

| Mode | Stats from | Layout | Win chance |
| --- | --- | --- | --- |
| Competitive, Premier | Recent competitive games, with RR | Two teams | Yes |
| Unrated, Swiftplay, Spike Rush | Recent games in that mode | Two teams | Yes |
| Team Deathmatch, Escalation | Recent games in that mode, with kills per game | Two teams | No |
| Deathmatch | Recent deathmatches: placement and kills per game | One list of everyone | No |
| Custom | Recent competitive games | Two teams | Yes |

If a player has no recent games in the mode you're playing, their stats come from competitive, and the details panel says so. Rank is always their competitive rank.

Fan-made. Not endorsed by Riot Games.

## Download

**[Download SpikeScout.exe](https://github.com/sammeru/spike-scout-overlay/releases/latest/download/SpikeScout.exe)**, then double-click it. No install needed.

Windows may say "Windows protected your PC" because the app isn't signed: click **More info**, then **Run anyway**. It runs from the tray icon near the clock.

## Run it from the code (Windows)

You need Node.js 20 or newer (nodejs.org).

```bash
npm install
```

See the overlay with a sample lobby, no game needed:

```bash
npm run mock
```

Other sample modes: `npm run mock:tdm` (team deathmatch) and `npm run mock:dm` (deathmatch).

Use it for real: start VALORANT, then

```bash
npm start
```

Build a single `.exe` you can run without Node:

```bash
npm run dist
```

The exe lands in `dist/`.

**Set VALORANT to Windowed Fullscreen** (Settings → Video → Display Mode). In exclusive Fullscreen, no overlay can draw on top of the game.

## Controls

| Key | Does |
| --- | --- |
| Ctrl+Shift+S | Show or hide the overlay |
| Ctrl+Shift+X | Click-through on/off (lets your clicks pass through to the game) |
| Click a player | Agent pool and last games |
| Drag the top bar | Move the overlay |

It pops up on its own at agent select, and for 25 seconds when the match loads. There's also a tray icon with the same options.

## How it works

1. Reads the Riot Client's lockfile (`%LOCALAPPDATA%\Riot Games\Riot Client\Config\lockfile`) to reach the client's local API on 127.0.0.1.
2. Gets your session tokens, region and game version from the client.
3. Every 4 seconds asks Riot's game servers whether you're in agent select or a match, and who's in it.
4. Looks up each player's rank (`mmr`), last competitive games (`competitiveupdates`, `match-details`) and names (`name-service`).
5. Agent and map names come from valorant-api.com, a community asset API. If it's unreachable, names fall back to ids.

Code: `src/riot.js` (API calls), `src/scout.js` (stats, tags, win chance), `src/main.js` (window, hotkeys, polling), `src/ui/` (the overlay).

## Things to know

- **Unofficial API, use at your own risk.** These are the same endpoints the game client uses, not Riot's public developer API. Tools like this have been around for years and are read-only: it doesn't touch the game's memory or files, inject anything, or automate input. But Riot doesn't officially support it, and they can change or block these endpoints at any time.
- **Hidden names stay hidden.** Players who turned on "Hide my name" show as *Hidden name* unless they're in your party. Their rank and stats still show.
- **Enemies appear once the match loads.** During agent select, Riot only tells you about your own team.
- **Rate limits.** It fetches 5 games per player (about 50 requests per lobby, with shared games cached) and backs off when Riot says to slow down. Stats fill in over 10–30 seconds.
- **Win chance is a rough estimate** from rank, win rate and K/D, not a prediction model.
- The smurf tag is a heuristic (low account level or few games, with very high K/D, headshot % or win rate). Treat it as a hint.

## Tests

```bash
npm test
```

Runs the stats and tagging logic against canned API responses.
