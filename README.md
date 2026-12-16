# Tiny Brain Tanks

**[Play in the browser](https://ai-safeter.github.io/tiny-brain-tanks/)**

[![Three trained bots in a free-for-all](docs/match.gif)](docs/match.mp4)

The three strongest bots fighting each other: the 1000-parameter net (blue, generation 1103) against the two 500-parameter nets (generations 842 and 586). [Full clip (mp4)](docs/match.mp4), recorded with `node promo/make-videos.js match`.

Top-down tank battle (1:1 or a 1:1:1 free-for-all) against bots driven by a neural network of 100 to 1000 parameters (19 inputs, 4 to 40 hidden, 5 outputs): Easy 100, Medium 250, Hard and Extreme Hard 500, You Cannot Beat This 1000 (40 hidden).

- `index.html` — the built game, a single self-contained file. Open it in a browser.
- `sim.js` — deterministic simulation and the policy network, shared by game and trainer.
- `train.js` — trains the bot with a cross-entropy evolution strategy (`node train.js GENS HIDDEN [WARM_FILE] [OUT_FILE]`), writes snapshot files `ckpts*.json`.
- `template.html` + `build.js` — `node build.js` picks 5 training snapshots, one per level, and writes `index.html`.

From Hard upward the bots reload 1.2x faster than the player.

Controls: arrow keys drive, the gun aims and fires by itself, Space raises a 2-second shield (10 s recharge, no firing while it is up); the bot has one too. 16 maps with breakable crates, picked at random each round.
