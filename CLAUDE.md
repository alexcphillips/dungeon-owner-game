# dungeon-owner-game

You are the master of a dungeon. You carve it out of rock, fill it with traps, monsters and treasure, and write the rules they follow. Adventurers come for the treasure, and you tempt them to stay one room too long. It plays on a phone first, in portrait and landscape, and in a Mac browser.

It's made for fun, for the user and their family. It will also be public and could grow, so design it for real players: strangers, cheating, fairness, and reasons to keep playing. Don't use its size as a reason to lower the bar or to talk the user out of an idea.

## Where it stands
The real game has started: a natural cave, digging, traps, the gate, simple raids and the opening that teaches them. Monsters, rules, champions and crusaders aren't built yet. The files in `demo/` are old tests: use them as a reference for the look, but don't grow the game out of them.

## Where things are
- `src/sim/`: the simulation. `world.ts` is the game itself, `cave.ts` makes caves, `nav.ts` finds paths.
- `src/render/`: drawing in WebGL 2. `art.ts` holds every shape as SVG.
- `src/main.ts` and `src/ui/`: camera, touch, tutorial and buttons.
- `content/`: cave plans, pieces and visitors as data.

## Commands
Node 22 is needed (`nvm use 22`).
- `npm run dev`: play at http://localhost:5190. Add `?seed=5` for a set cave, and `&plan=spiral` for a set plan. Neither one saves.
- `npm run check`: types, tests and build. Run it before handing work back.
- `npm run shots`: plays the opening with real taps at three screen sizes and saves pictures to `shots/`. Run it after changing anything visible or touchable, and look at the pictures.
- `node scripts/caves.mjs`: how often each cave plan works. Run it after changing plans or the cave code.

## Weigh every feature against these
- **Greed is the heart of it.** Adventurers can leave. The best moments are when they should, and don't.
- **You outsmart the party before it arrives.** Planning is the skill. Nothing is triggered by hand during a raid.
- **Everything you gain comes from adventurers.** Nothing in the dungeon makes resources over time.
- **You design a place.** Shape, height and darkness matter. If it starts to look like equal boxes with jobs, it's turning into Fallout Shelter: stop and rethink.
- **Losses hurt without wrecking what was built.** Loot and gear can be taken. The dungeon itself never breaks.
- **No chores.** No repairs, no tapping to collect, no sorting junk.

## Read before working
Read only what the task needs.
- [docs/design.md](docs/design.md): what the game is and every decision so far. Search its `###` headers and read that part.
- [docs/art.md](docs/art.md): read before drawing or changing anything visible.
- [docs/roadmap.md](docs/roadmap.md): the open work, in order, and the open questions.
- [docs/README.md](docs/README.md): what goes in the docs. Read before editing them.

## Standing rules
- **Settled calls stay settled.** Anything marked *(user's call)* isn't re-argued. Anything marked *(default)* is Claude's suggestion: follow it, but say so if you find something better.
- **No more demos** *(user's call)*. Build new ideas in the real game, in steps small enough that the user can play each one before the next is built on it.
- **A damaged or old save is never thrown away.** Saves carry a version. A change to what they hold raises it and brings old ones along, with a test.
- **The simulation knows nothing about drawing.** No page, canvas or WebGL code in it. It takes a dungeon, its rules, a party and a seed, and always gives the same result, so it can run in tests, for raids while the player is away, and later on a server.
- **Check the balance by running it.** After changing rules, rewards or monsters, run many random dungeons without a browser. Look for a layout that beats everyone and for a way to earn without risk. The first demo had both, and only this found them.
- **All art is SVG shapes in code** *(user's call)*. No image files and no sprite sheets.
- **Check every screen** in phone portrait, phone landscape and Mac browser sizes before showing it.
- **Keep loading fast** *(user's call)*. Measure it when art or content is added.
- **Save the design as it changes.** When the user settles something, update `docs/design.md` in the same session.
- **Don't commit or push unless asked.**
- **The shooter (`mobile-extraction-shooter`) is a separate game.** Borrow its working habits, not its code or its design, unless the user asks.
