# Chess

A chess game you can play in the browser against a small engine that searches
for its own moves. No dependencies, no build step: open `index.html`.

```
python3 -m http.server 8000    # then open http://localhost:8000
```

## Playing

Click a piece to see its legal moves, then click a destination. Promotion asks
which piece you want. `Undo` takes back your move and the engine's reply, `Flip`
turns the board around, and the level selector trades search depth for response
time — Easy answers instantly, Hard spends about two seconds per move.

You play white. The engine plays black.

## The engine

`engine.js` is a from-scratch engine in a 0x88 board representation.

- **Search** — negamax with alpha-beta pruning, iterative deepening, and a
  quiescence search over captures and promotions so the horizon doesn't hide a
  hanging piece.
- **Ordering** — MVV-LVA: try capturing the most valuable piece with the least
  valuable attacker first, so the tree gets cut early.
- **Evaluation** — material plus piece-square tables, with a separate king table
  once enough material is off the board that the king should walk forward.
- **Rules** — castling, en passant, promotion, check detection, and all the draw
  conditions the interface reports.

The search yields to the event loop between root moves, so the page stays
responsive while it thinks.

## Verifying it

```
npm test        # node test/perft.js
```

Perft counts the legal move sequences at a given depth and compares them against
the published numbers for six standard test positions, which is the usual way to
prove a move generator handles castling, en passant, promotions, and pins
correctly. The suite also plays a self-test game to confirm the search never
returns an illegal move.
