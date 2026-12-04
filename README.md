# MELTDOWN LEXICON — 10 Shifts · 5 Tile Types · 6 Coolants · Tiles Rot With Every Word

[![make.fun](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01.svg)](https://make.fun/c/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)
[![rank](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/xclouds8/meltdown-lexicon-word-game/rank.svg)](https://make.fun/c/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)
[![reward](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/xclouds8/meltdown-lexicon-word-game/reward.svg)](https://make.fun/c/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)

A complete 2D word game for the [make.fun "Build a Word Game People Want to Play" bounty](https://make.fun/c/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01): an anagram rack where **every tile rots a little with each word you play** — spend a rotting tile before it turns red and drains your reactor core.

## Play

Open `game/index.html` in a desktop browser (or `node serve.ts` and visit http://localhost:8080). No build step, no network.

- **Click tiles / type letters** to build a word · **ENTER** submit · **BACKSPACE** undo · **ESC** help · **R** restart · **M** mute
- 10 shifts with points quotas, 5 tile types (Standard, Cryo, Volatile, Wild, Lead), 6 coolants picked between shifts, combo up to ×8
- Every word burns 5 stability and ticks down the tiles you did not use; a tile at 0 turns ROTTEN (red) and drains 3 stability per word until you spend it
- Restore: 3 letters +10 · 4 letters +18 · 5+ letters +30 · stale word = half · stability 0% = MELTDOWN · clear SHIFT 10 to win
- **Live preview:** while you build a word, the BUILD slot shows the predicted points, stability change, and which tiles will rot out — before you commit
- **Decomposed receipt:** after each word, the receipt names the word and its role (`LAST WORD RELAY · 22 pts × COMBO x4 = +88`), the stability restore, rotten tiles cleared, and the score before → after — while you build the next word the preview is labelled `NEXT WORD`, so the two numbers never read as a conflict
- **Staircase rack:** tiles sit hottest → coolest down a staircase ending at a red MELT LINE, so rot is a position, not just a number; a shield badge marks rot-immune tiles
- **Staged screenshots:** `?shot=cover|howto|coolant|end&seed=N` replays one recorded playthrough (seed 5: 82 actions, win 1680) and stops at a defined snapshot, so all four shots share one game state — cover (play frame with the LAST WORD receipt + NEXT WORD preview), how-to-play (rules, controls, twist, all 5 tile types, all 6 coolants), coolant-pick (the 6 cards between shifts), end (SHIFT 10 CLEARED)

## Structure

- `game/src/words.js` — dictionary (796 own-written words) + validation
- `game/src/tiles.js` — tile types + rot
- `game/src/decay.js` — stability drain
- `game/src/scoring.js` — combo + stale rules + points
- `game/src/shifts.js` — shift / quota table (10 shifts)
- `game/src/coolants.js` — 6 coolants
- `game/src/ui_rack.js` — the letter rack: big tiles with rot rings
- `game/src/ui_hud.js` — score / stability / combo / quota panels
- `game/src/screens.js` — title, how-to-play, play, coolant pick, end screens
- `game/src/audio.js` — synthesised SFX (WebAudio, no files)
- `game/src/main.js` — boot, loop, input, staged screenshots (`?shot=`)
