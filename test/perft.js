const E = require("../engine.js");

const cases = [
  ["startpos", E.START_FEN, [20, 400, 8902, 197281]],
  [
    "kiwipete",
    "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1",
    [48, 2039, 97862],
  ],
  ["position 3", "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", [14, 191, 2812, 43238]],
  [
    "position 4",
    "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1",
    [6, 264, 9467],
  ],
  [
    "position 5",
    "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8",
    [44, 1486, 62379],
  ],
  [
    "position 6",
    "r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10",
    [46, 2079, 89890],
  ],
];

let failures = 0;

for (const [name, fen, expected] of cases) {
  const st = E.parseFen(fen);
  for (let depth = 1; depth <= expected.length; depth++) {
    const started = Date.now();
    const got = E.perft(st, depth);
    const want = expected[depth - 1];
    const ok = got === want;
    if (!ok) failures++;
    console.log(
      `${ok ? "ok  " : "FAIL"} ${name} depth ${depth}: ${got}` +
        (ok ? ` (${Date.now() - started}ms)` : ` expected ${want}`),
    );
  }
}

// Sanity: games terminate, never produce illegal moves.
const st = E.parseFen(E.START_FEN);
const seen = new Set();
let moves = 0;
let state = st;
while (moves < 300) {
  const legal = E.legalMoves(state);
  if (legal.length === 0) break;
  const key = Array.from(state.b).join(",") + state.turn + state.castling + state.ep;
  if (seen.has(key)) break;
  seen.add(key);
  const res = E.searchBestMoveSync(state, 2);
  if (res.move === 0) throw new Error("search returned no move with moves available");
  state = E.makeMove(state, res.move);
  moves++;
}
console.log(`self-play ok: ${moves} plies, terminal=${E.legalMoves(state).length === 0}`);

if (failures > 0) {
  console.error(`${failures} perft failures`);
  process.exit(1);
}
console.log("all perft counts match");
