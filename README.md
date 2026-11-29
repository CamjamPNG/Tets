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

`engine.js` is a from-scratch engine in a 0x88 board representation, moving
roughly a million nodes per second in a browser.

- **Search** — negamax with alpha-beta, iterative deepening, and a quiescence
  search over captures and promotions so the horizon doesn't hide a hanging
  piece. In two seconds it reaches depth 10 in the opening and depth 9 in the
  middlegame.
- **Transposition table** — a million entries keyed on a Zobrist hash, so a
  position reached by two move orders is searched once. Mate scores are stored
  relative to the node so they stay correct at any depth.
- **Pruning** — null-move pruning (skipping the move when passing still beats
  beta, which means the real move is at least as good) and late move reductions,
  which search unlikely quiet moves shallower and re-search them properly only
  when they turn out to beat alpha.
- **Ordering** — transposition-table move first, then MVV-LVA captures, then
  killers and a history heuristic. Good ordering is what makes alpha-beta cut
  at all.
- **Evaluation** — material, piece-square tables, a separate king table for the
  endgame, the bishop pair, passed pawns scaled by rank and pushed harder when
  the enemy king is far away, doubled and isolated pawns, and a pawn shield in
  front of a castled king.

The search yields to the event loop between root moves and aborts cleanly when
its time is up, so the page stays responsive and always plays a fully searched
move.

## Strength

Measured against Stockfish 16's calibrated strength limiter (`UCI_Elo`), twelve
games per anchor:

| Level | Search | Approx. rating |
|---|---|---|
| Easy | depth 2, 200ms | ~1450 |
| Medium | 700ms, iterative deepening | ~1900 |
| Hard | 2.2s, iterative deepening | ~2150 |

Two caveats on those numbers. Twelve games per anchor carries roughly ±170 Elo
of sampling error, and Stockfish's `UCI_Elo` is internally calibrated rather than
exact, so read them as bands: Hard is somewhere in 2000-2300. The honest
headline is the head-to-head measurement — this engine scores 81% (34/42 games)
against the version that had no transposition table, which is about 250 Elo.

## Verifying it

```
npm test
```

Two suites. `test/perft.js` counts the legal move sequences at a given depth and
compares them against the published numbers for six standard test positions,
which is the usual way to prove a move generator handles castling, en passant,
promotions, and pins correctly. `test/search.js` checks that the incrementally
maintained Zobrist hash always equals a hash recomputed from scratch — including
after castling, en passant, and promotion — and that self-play never produces an
illegal move or hash drift.
