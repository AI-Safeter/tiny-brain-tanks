# Tiny Brain Tanks

Top-down tank battle (1:1 or a 1:1:1 free-for-all) against bots driven by a neural network with exactly 500 parameters (19 inputs, 20 hidden, 5 outputs).

- `index.html` — the built game, a single self-contained file. Open it in a browser.
- `sim.js` — deterministic simulation and the policy network, shared by game and trainer.
- `train.js` — trains the bot with a cross-entropy evolution strategy (`node train.js 400`), writes `ckpts.json`.
- `template.html` + `build.js` — `node build.js` picks 4 training snapshots (Easy, Medium, Hard, Extreme Hard) and writes `index.html`.

Controls: arrow keys drive, the gun aims and fires by itself, Space raises a 2-second shield (10 s recharge, no firing while it is up); the bot has one too. 16 maps with breakable crates, picked at random each round.
