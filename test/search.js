const E = require("../engine.js");

// 1. incremental zobrist hash must match a from-scratch recomputation
let state = E.parseFen(E.START_FEN);
let checked = 0;
for (let i = 0; i < 400; i++) {
  const legal = E.legalMoves(state);
  if (!legal.length) break;
  state = E.makeMove(state, legal[Math.floor(Math.random() * legal.length)]);
  if (state.hash !== E.hashOf(state)) {
    throw new Error(`hash mismatch after move ${i}: ${state.hash} vs ${E.hashOf(state)}`);
  }
  checked++;
  if (state.half >= 100) break;
}
console.log(`zobrist ok: ${checked} plies of incremental hashing match`);

// 2. hash must survive castle, en passant and promotion
const cases = [
  ["castle", "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1", "O-O"],
  ["promotion", "8/4P3/8/8/8/8/k7/7K w - - 0 1", "e8=Q"],
  ["en passant", "rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3", "exf6"],
];
for (const [name, fen, san] of cases) {
  const st = E.parseFen(fen);
  const move = E.legalMoves(st).find((m) => E.toSan(st, m) === san);
  if (!move) throw new Error(`${name}: ${san} not generated`);
  const next = E.makeMove(st, move);
  if (next.hash !== E.hashOf(next)) throw new Error(`${name}: hash mismatch`);
  console.log(`zobrist ok after ${name} (${san})`);
}

// 3. the search still finds forced mates and never returns an illegal move
const mateIn1 = E.parseFen("6k1/5ppp/8/8/8/8/8/R6K w - - 0 1");
const mate = E.searchBestMoveSync(mateIn1, 4);
if (E.toSan(mateIn1, mate.move) !== "Ra8#") throw new Error("missed mate in 1: " + E.toSan(mateIn1, mate.move));
console.log("search ok: finds Ra8# in 1");

const mateIn2 = E.parseFen("r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 4 4");
const m2 = E.searchBestMoveSync(mateIn2, 5);
console.log(`mate in 2 position -> ${E.toSan(mateIn2, m2.move)} (score ${m2.score})`);

// 4. no illegal moves and no crashes over a full self-play game
let s = E.parseFen(E.START_FEN);
let plies = 0;
const seen = new Set();
while (plies < 300) {
  const legal = E.legalMoves(s);
  if (!legal.length) break;
  const key = s.hash + "|" + s.half;
  if (seen.has(key)) break;
  seen.add(key);
  const res = E.searchBestMoveSync(s, 4);
  if (!legal.includes(res.move)) throw new Error(`illegal move at ply ${plies}`);
  s = E.makeMove(s, res.move);
  if (s.hash !== E.hashOf(s)) throw new Error("hash drift in self-play at ply " + plies);
  plies++;
}
console.log(`self-play ok: ${plies} plies, ${E.legalMoves(s).length === 0 ? "terminal" : "stopped"}`);
