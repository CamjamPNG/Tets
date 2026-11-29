/*
 * A small chess engine: 0x88 board, negamax with alpha-beta, a transposition
 * table, null-move pruning, late move reductions, quiescence search and a
 * piece-square-table evaluation with pawn structure and king safety.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ChessEngine = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;

  const KNIGHT_OFF = [-33, -31, -18, -14, 14, 18, 31, 33];
  const BISHOP_OFF = [-17, -15, 15, 17];
  const ROOK_OFF = [-16, -1, 1, 16];
  const KING_OFF = [-17, -16, -15, -1, 1, 15, 16, 17];

  const MATE = 100000;
  const MATE_BOUND = MATE - 1000;
  const INF = 1000000;

  const VALUE = [0, 100, 320, 330, 500, 900, 0];
  const MAX_PLY = 64;

  // Tables are written from White's view with rank 8 first.
  const PST_PAWN = [
    0, 0, 0, 0, 0, 0, 0, 0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
    5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0,
    5, -5, -10, 0, 0, -10, -5, 5,
    5, 10, 10, -20, -20, 10, 10, 5,
    0, 0, 0, 0, 0, 0, 0, 0,
  ];
  const PST_KNIGHT = [
    -50, -40, -30, -30, -30, -30, -40, -50,
    -40, -20, 0, 0, 0, 0, -20, -40,
    -30, 0, 10, 15, 15, 10, 0, -30,
    -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30,
    -30, 5, 10, 15, 15, 10, 5, -30,
    -40, -20, 0, 5, 5, 0, -20, -40,
    -50, -40, -30, -30, -30, -30, -40, -50,
  ];
  const PST_BISHOP = [
    -20, -10, -10, -10, -10, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 10, 10, 5, 0, -10,
    -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10,
    -10, 10, 10, 10, 10, 10, 10, -10,
    -10, 5, 0, 0, 0, 0, 5, -10,
    -20, -10, -10, -10, -10, -10, -10, -20,
  ];
  const PST_ROOK = [
    0, 0, 0, 0, 0, 0, 0, 0,
    5, 10, 10, 10, 10, 10, 10, 5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    0, 0, 0, 5, 5, 0, 0, 0,
  ];
  const PST_QUEEN = [
    -20, -10, -10, -5, -5, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 5, 5, 5, 0, -10,
    -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5,
    -10, 5, 5, 5, 5, 5, 0, -10,
    -10, 0, 5, 0, 0, 0, 0, -10,
    -20, -10, -10, -5, -5, -10, -10, -20,
  ];
  const PST_KING_MID = [
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20,
    -10, -20, -20, -20, -20, -20, -20, -10,
    20, 20, 0, 0, 0, 0, 20, 20,
    20, 30, 10, 0, 0, 10, 30, 20,
  ];
  const PST_KING_END = [
    -50, -40, -30, -20, -20, -30, -40, -50,
    -30, -20, -10, 0, 0, -10, -20, -30,
    -30, -10, 20, 30, 30, 20, -10, -30,
    -30, -10, 30, 40, 40, 30, -10, -30,
    -30, -10, 30, 40, 40, 30, -10, -30,
    -30, -10, 20, 30, 30, 20, -10, -30,
    -30, -30, 0, 0, 0, 0, -30, -30,
    -50, -30, -30, -30, -30, -30, -30, -50,
  ];

  const PST = [null, PST_PAWN, PST_KNIGHT, PST_BISHOP, PST_ROOK, PST_QUEEN, PST_KING_MID];
  const PASSED_BONUS = [0, 8, 16, 32, 56, 88, 130, 0];

  // --- zobrist hashing -------------------------------------------------------

  function makePrng() {
    let state = 0x1a2b3c4d | 0;
    return function () {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      return state | 0;
    };
  }

  const rand = makePrng();
  const Z_PIECE = [];
  for (let p = 0; p < 12; p++) {
    const row = new Int32Array(128);
    for (let sq = 0; sq < 128; sq++) row[sq] = rand();
    Z_PIECE.push(row);
  }
  const Z_CASTLING = new Int32Array(16);
  for (let i = 0; i < 16; i++) Z_CASTLING[i] = rand();
  const Z_EP = new Int32Array(8);
  for (let i = 0; i < 8; i++) Z_EP[i] = rand();
  const Z_TURN = rand();

  // piece index: white 1..6 -> 0..5, black -1..-6 -> 6..11
  function pieceIndex(piece) {
    return piece > 0 ? piece - 1 : 5 - piece;
  }

  // --- move encoding: from(7) to(7) promo(3) enPassant(1) ---------------------

  function encode(from, to, promo, enPassant) {
    return from | (to << 7) | (promo << 14) | (enPassant << 17);
  }
  const moveFrom = (m) => m & 127;
  const moveTo = (m) => (m >> 7) & 127;
  const movePromo = (m) => (m >> 14) & 7;
  const moveIsEnPassant = (m) => (m >> 17) & 1;

  // --- position --------------------------------------------------------------

  const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

  const PIECE_CHAR = { p: PAWN, n: KNIGHT, b: BISHOP, r: ROOK, q: QUEEN, k: KING };

  function squareName(sq) {
    return "abcdefgh"[sq & 7] + String((sq >> 4) + 1);
  }

  function squareFromName(name) {
    const file = name.charCodeAt(0) - 97;
    const rank = name.charCodeAt(1) - 49;
    return rank * 16 + file;
  }

  function parseFen(fen) {
    const board = new Int8Array(128);
    const parts = fen.trim().split(/\s+/);
    const rows = parts[0].split("/");
    let wk = -1, bk = -1;
    for (let r = 0; r < 8; r++) {
      let file = 0;
      for (const ch of rows[r]) {
        if (ch >= "1" && ch <= "8") {
          file += Number(ch);
          continue;
        }
        const lower = ch.toLowerCase();
        const type = PIECE_CHAR[lower];
        if (!type) throw new Error("bad FEN piece: " + ch);
        const sq = (7 - r) * 16 + file;
        board[sq] = ch === lower ? -type : type;
        if (type === KING) {
          if (ch === lower) bk = sq;
          else wk = sq;
        }
        file++;
      }
    }
    let castling = 0;
    const rights = parts[2] || "-";
    if (rights.includes("K")) castling |= 1;
    if (rights.includes("Q")) castling |= 2;
    if (rights.includes("k")) castling |= 4;
    if (rights.includes("q")) castling |= 8;
    let ep = -1;
    if (parts[3] && parts[3] !== "-") ep = squareFromName(parts[3]);

    const turn = parts[1] === "b" ? -1 : 1;
    const state = {
      b: board,
      turn,
      castling,
      ep,
      half: Number(parts[4] || 0),
      wk,
      bk,
      hash: 0,
    };
    state.hash = hashOf(state);
    return state;
  }

  function hashOf(st) {
    let hash = 0;
    const b = st.b;
    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) {
        sq += 7;
        continue;
      }
      const piece = b[sq];
      if (piece) hash ^= Z_PIECE[pieceIndex(piece)][sq];
    }
    hash ^= Z_CASTLING[st.castling];
    if (st.ep >= 0) hash ^= Z_EP[st.ep & 7];
    if (st.turn === -1) hash ^= Z_TURN;
    return hash;
  }

  // --- attack detection ------------------------------------------------------

  function isAttacked(b, sq, by) {
    if (by === 1) {
      const a = sq - 15, c = sq - 17;
      if (!(a & 0x88) && b[a] === PAWN) return true;
      if (!(c & 0x88) && b[c] === PAWN) return true;
    } else {
      const a = sq + 15, c = sq + 17;
      if (!(a & 0x88) && b[a] === -PAWN) return true;
      if (!(c & 0x88) && b[c] === -PAWN) return true;
    }

    const knight = by * KNIGHT, king = by * KING;
    for (let i = 0; i < 8; i++) {
      const t = sq + KNIGHT_OFF[i];
      if (!(t & 0x88) && b[t] === knight) return true;
    }
    for (let i = 0; i < 8; i++) {
      const t = sq + KING_OFF[i];
      if (!(t & 0x88) && b[t] === king) return true;
    }

    const bishop = by * BISHOP, rook = by * ROOK, queen = by * QUEEN;
    for (let i = 0; i < 4; i++) {
      const off = BISHOP_OFF[i];
      let t = sq + off;
      while (!(t & 0x88)) {
        const p = b[t];
        if (p !== 0) {
          if (p === bishop || p === queen) return true;
          break;
        }
        t += off;
      }
    }
    for (let i = 0; i < 4; i++) {
      const off = ROOK_OFF[i];
      let t = sq + off;
      while (!(t & 0x88)) {
        const p = b[t];
        if (p !== 0) {
          if (p === rook || p === queen) return true;
          break;
        }
        t += off;
      }
    }
    return false;
  }

  function inCheck(st) {
    return isAttacked(st.b, st.turn === 1 ? st.wk : st.bk, -st.turn);
  }

  // --- move generation -------------------------------------------------------

  function genMoves(st, capturesOnly) {
    const b = st.b, us = st.turn, moves = [];
    const theirPieces = -us;

    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) {
        sq += 7;
        continue;
      }
      const piece = b[sq];
      if (piece === 0 || piece * us < 0) continue;
      const type = piece < 0 ? -piece : piece;

      if (type === PAWN) {
        const dir = us === 1 ? 16 : -16;
        const startRank = us === 1 ? 1 : 6;
        const promoRank = us === 1 ? 7 : 0;

        const one = sq + dir;
        if (!(one & 0x88) && b[one] === 0) {
          if (one >> 4 === promoRank) {
            for (let p = KNIGHT; p <= QUEEN; p++) moves.push(encode(sq, one, p, 0));
          } else if (!capturesOnly) {
            moves.push(encode(sq, one, 0, 0));
            if (sq >> 4 === startRank) {
              const two = one + dir;
              if (b[two] === 0) moves.push(encode(sq, two, 0, 0));
            }
          }
        }
        for (let dc = -1; dc <= 1; dc += 2) {
          const to = sq + dir + dc;
          if (to & 0x88) continue;
          const target = b[to];
          if (target !== 0 && target * us < 0) {
            if (to >> 4 === promoRank) {
              for (let p = KNIGHT; p <= QUEEN; p++) moves.push(encode(sq, to, p, 0));
            } else moves.push(encode(sq, to, 0, 0));
          } else if (to === st.ep) {
            moves.push(encode(sq, to, 0, 1));
          }
        }
        continue;
      }

      if (type === KNIGHT || type === KING) {
        const offsets = type === KNIGHT ? KNIGHT_OFF : KING_OFF;
        for (let i = 0; i < 8; i++) {
          const to = sq + offsets[i];
          if (to & 0x88) continue;
          const target = b[to];
          if (target === 0) {
            if (!capturesOnly) moves.push(encode(sq, to, 0, 0));
          } else if (target * us < 0) {
            moves.push(encode(sq, to, 0, 0));
          }
        }
        if (type === KING && !capturesOnly) {
          const home = us === 1 ? 4 : 116;
          if (sq === home) {
            const kingSide = us === 1 ? 1 : 4;
            const queenSide = us === 1 ? 2 : 8;
            if (
              (st.castling & kingSide) &&
              b[home + 1] === 0 && b[home + 2] === 0 &&
              !isAttacked(b, home, theirPieces) &&
              !isAttacked(b, home + 1, theirPieces) &&
              !isAttacked(b, home + 2, theirPieces)
            ) {
              moves.push(encode(sq, home + 2, 0, 0));
            }
            if (
              (st.castling & queenSide) &&
              b[home - 1] === 0 && b[home - 2] === 0 && b[home - 3] === 0 &&
              !isAttacked(b, home, theirPieces) &&
              !isAttacked(b, home - 1, theirPieces) &&
              !isAttacked(b, home - 2, theirPieces)
            ) {
              moves.push(encode(sq, home - 2, 0, 0));
            }
          }
        }
        continue;
      }

      const offsets = type === BISHOP ? BISHOP_OFF : type === ROOK ? ROOK_OFF : KING_OFF;
      for (let i = 0; i < offsets.length; i++) {
        const off = offsets[i];
        let to = sq + off;
        while (!(to & 0x88)) {
          const target = b[to];
          if (target === 0) {
            if (!capturesOnly) moves.push(encode(sq, to, 0, 0));
          } else {
            if (target * us < 0) moves.push(encode(sq, to, 0, 0));
            break;
          }
          to += off;
        }
      }
    }
    return moves;
  }

  // --- making moves ----------------------------------------------------------

  function makeMove(st, move) {
    const from = moveFrom(move);
    const to = moveTo(move);
    const promo = movePromo(move);
    const enPassant = moveIsEnPassant(move);

    const b = new Int8Array(st.b);
    const us = st.turn;
    const piece = b[from];
    const type = piece < 0 ? -piece : piece;
    const captured = b[to];

    let hash = st.hash;
    let wk = st.wk, bk = st.bk;
    let castling = st.castling;

    hash ^= Z_PIECE[pieceIndex(piece)][from];
    hash ^= Z_PIECE[pieceIndex(piece)][to];
    if (captured) hash ^= Z_PIECE[pieceIndex(captured)][to];

    b[to] = piece;
    b[from] = 0;

    if (enPassant) {
      const capSq = to - (us === 1 ? 16 : -16);
      hash ^= Z_PIECE[pieceIndex(-us * PAWN)][capSq];
      b[capSq] = 0;
    }

    if (type === KING) {
      if (to - from === 2) {
        hash ^= Z_PIECE[pieceIndex(us * ROOK)][to + 1];
        hash ^= Z_PIECE[pieceIndex(us * ROOK)][to - 1];
        b[to - 1] = b[to + 1];
        b[to + 1] = 0;
      } else if (from - to === 2) {
        hash ^= Z_PIECE[pieceIndex(us * ROOK)][to - 2];
        hash ^= Z_PIECE[pieceIndex(us * ROOK)][to + 1];
        b[to + 1] = b[to - 2];
        b[to - 2] = 0;
      }
      if (us === 1) {
        wk = to;
        castling &= ~3;
      } else {
        bk = to;
        castling &= ~12;
      }
    }

    if (promo) {
      hash ^= Z_PIECE[pieceIndex(us * PAWN)][to];
      hash ^= Z_PIECE[pieceIndex(promo * us)][to];
      b[to] = promo * us;
    }

    for (let i = 0; i < 2; i++) {
      const sq = i === 0 ? from : to;
      if (sq === 0) castling &= ~2;
      else if (sq === 7) castling &= ~1;
      else if (sq === 112) castling &= ~8;
      else if (sq === 119) castling &= ~4;
    }

    let ep = -1;
    if (type === PAWN && Math.abs(to - from) === 32) ep = from + (us === 1 ? 16 : -16);

    if (castling !== st.castling) hash ^= Z_CASTLING[st.castling] ^ Z_CASTLING[castling];
    if (st.ep >= 0) hash ^= Z_EP[st.ep & 7];
    if (ep >= 0) hash ^= Z_EP[ep & 7];
    hash ^= Z_TURN;

    const resetClock = type === PAWN || captured !== 0 || enPassant;
    return {
      b,
      turn: -us,
      castling,
      ep,
      half: resetClock ? 0 : st.half + 1,
      wk,
      bk,
      hash,
    };
  }

  function makeNull(st) {    let hash = st.hash;
    if (st.ep >= 0) hash ^= Z_EP[st.ep & 7];
    hash ^= Z_TURN;
    return {
      b: st.b,
      turn: -st.turn,
      castling: st.castling,
      ep: -1,
      half: st.half + 1,
      wk: st.wk,
      bk: st.bk,
      hash,
    };
  }

  function legalMoves(st) {
    const us = st.turn;
    const out = [];
    for (const move of genMoves(st, false)) {
      const next = makeMove(st, move);
      if (!isAttacked(next.b, us === 1 ? next.wk : next.bk, -us)) out.push(move);
    }
    return out;
  }

  // --- evaluation ------------------------------------------------------------

  const wpCount = new Int32Array(8);
  const bpCount = new Int32Array(8);
  const wpTop = new Int32Array(8);
  const bpBottom = new Int32Array(8);

  function evaluate(st) {
    const b = st.b;
    let score = 0;
    let phaseMaterial = 0;
    let whiteBishops = 0, blackBishops = 0;
    const wpSquares = [], bpSquares = [];

    wpCount.fill(0);
    bpCount.fill(0);
    wpTop.fill(-1);
    bpBottom.fill(8);

    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) {
        sq += 7;
        continue;
      }
      const piece = b[sq];
      if (piece === 0) continue;
      const white = piece > 0;
      const type = white ? piece : -piece;
      if (type !== KING && type !== PAWN) phaseMaterial += VALUE[type];
      if (type === BISHOP) {
        if (white) whiteBishops++;
        else blackBishops++;
      }
      if (type === PAWN) {
        const file = sq & 7, rank = sq >> 4;
        if (white) {
          wpCount[file]++;
          if (rank > wpTop[file]) wpTop[file] = rank;
          wpSquares.push(sq);
        } else {
          bpCount[file]++;
          if (rank < bpBottom[file]) bpBottom[file] = rank;
          bpSquares.push(sq);
        }
      }
    }

    const endgame = phaseMaterial < 1300;

    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) {
        sq += 7;
        continue;
      }
      const piece = b[sq];
      if (piece === 0) continue;
      const white = piece > 0;
      const type = white ? piece : -piece;
      const file = sq & 7;
      const rank = sq >> 4;
      const table = type === KING && endgame ? PST_KING_END : PST[type];
      const index = white ? (7 - rank) * 8 + file : rank * 8 + file;
      const value = VALUE[type] + table[index];
      score += white ? value : -value;
    }

    if (whiteBishops >= 2) score += 32;
    if (blackBishops >= 2) score -= 32;

    for (const sq of wpSquares) {
      const file = sq & 7, rank = sq >> 4;
      if (wpCount[file] > 1) score -= 12;
      const left = file > 0 ? wpCount[file - 1] : 0;
      const right = file < 7 ? wpCount[file + 1] : 0;
      if (left === 0 && right === 0) score -= 16;
      const blocked =
        (file > 0 && bpBottom[file - 1] < rank) ||
        (bpBottom[file] < rank) ||
        (file < 7 && bpBottom[file + 1] < rank);
      if (!blocked) score += PASSED_BONUS[rank];
      if (endgame) {
        const kingDist = Math.abs((st.bk & 7) - file) + Math.abs((st.bk >> 4) - rank);
        score += Math.max(0, 6 - kingDist) * 4;
      }
    }

    for (const sq of bpSquares) {
      const file = sq & 7, rank = sq >> 4;
      if (bpCount[file] > 1) score += 12;
      const left = file > 0 ? bpCount[file - 1] : 0;
      const right = file < 7 ? bpCount[file + 1] : 0;
      if (left === 0 && right === 0) score += 16;
      const blocked =
        (file > 0 && wpTop[file - 1] > rank) ||
        (wpTop[file] > rank) ||
        (file < 7 && wpTop[file + 1] > rank);
      if (!blocked) score -= PASSED_BONUS[7 - rank];
      if (endgame) {
        const kingDist = Math.abs((st.wk & 7) - file) + Math.abs((st.wk >> 4) - rank);
        score -= Math.max(0, 6 - kingDist) * 4;
      }
    }

    if (!endgame) {
      score += kingShield(b, st.wk, 1) - kingShield(b, st.bk, -1);
      score += 8 * st.turn;
    }

    return score;
  }

  function kingShield(b, kingSq, side) {
    if (kingSq < 0) return 0;
    const file = kingSq & 7;
    const rank = kingSq >> 4;
    let bonus = 0;
    const dir = side === 1 ? 1 : -1;
    for (let df = -1; df <= 1; df++) {
      const f = file + df;
      if (f < 0 || f > 7) continue;
      for (let step = 1; step <= 2; step++) {
        const r = rank + dir * step;
        if (r < 0 || r > 7) break;
        const sq = r * 16 + f;
        if (b[sq] === side * PAWN) {
          bonus += step === 1 ? 12 : 6;
          break;
        }
      }
    }
    return bonus;
  }

  function evaluateForSideToMove(st) {
    return evaluate(st) * st.turn;
  }

  // --- transposition table ---------------------------------------------------

  const TT_BITS = 20;
  const TT_SIZE = 1 << TT_BITS;
  const TT_MASK = TT_SIZE - 1;
  const ttKey = new Int32Array(TT_SIZE);
  const ttMove = new Int32Array(TT_SIZE);
  const ttScore = new Int32Array(TT_SIZE);
  const ttDepth = new Int8Array(TT_SIZE);
  const ttFlag = new Uint8Array(TT_SIZE);

  const EXACT = 1, LOWER = 2, UPPER = 3;

  function ttProbe(st, depth, alpha, beta, ply) {
    const i = st.hash & TT_MASK;
    if (ttFlag[i] === 0 || ttKey[i] !== st.hash) return null;
    let score = ttScore[i];
    if (score > MATE_BOUND) score -= ply;
    else if (score < -MATE_BOUND) score += ply;
    return {
      move: ttMove[i],
      score,
      depth: ttDepth[i],
      usable:
        (ttFlag[i] === EXACT) ||
        (ttFlag[i] === LOWER && score >= beta) ||
        (ttFlag[i] === UPPER && score <= alpha),
    };
  }

  function ttStore(st, depth, score, flag, move, ply) {
    const i = st.hash & TT_MASK;
    if (ttFlag[i] !== 0 && ttKey[i] === st.hash && depth < ttDepth[i]) return;
    if (score > MATE_BOUND) score += ply;
    else if (score < -MATE_BOUND) score -= ply;
    ttKey[i] = st.hash;
    ttMove[i] = move;
    ttScore[i] = score;
    ttDepth[i] = depth > 127 ? 127 : depth;
    ttFlag[i] = flag;
  }

  function clearTT() {
    ttFlag.fill(0);
    ttKey.fill(0);
  }

  // --- search ----------------------------------------------------------------

  const killers = new Int32Array(MAX_PLY * 2);
  const history = new Int32Array(128 * 128);

  let nodeCount = 0;
  let deadline = 0;
  let aborted = false;

  function orderMoves(st, moves, ttMove, ply) {
    const b = st.b;
    const scored = new Array(moves.length);
    for (let i = 0; i < moves.length; i++) {
      const move = moves[i];
      let s;
      if (move === ttMove) {
        s = 1e9;
      } else {
        const to = moveTo(move);
        const from = moveFrom(move);
        const victim = b[to];
        const promo = movePromo(move);
        if (victim !== 0) {
          const v = VALUE[victim < 0 ? -victim : victim];
          const a = VALUE[b[from] < 0 ? -b[from] : b[from]];
          s = 1e6 + v * 16 - a;
        } else if (moveIsEnPassant(move)) {
          s = 1e6 + VALUE[PAWN] * 16 - VALUE[PAWN];
        } else if (promo) {
          s = 8e5 + VALUE[promo];
        } else if (ply < MAX_PLY && move === killers[ply * 2]) {
          s = 7e5;
        } else if (ply < MAX_PLY && move === killers[ply * 2 + 1]) {
          s = 6.9e5;
        } else {
          s = history[from * 128 + to];
        }
      }
      scored[i] = [s, move];
    }
    scored.sort((x, y) => y[0] - x[0]);
    const out = new Array(moves.length);
    for (let i = 0; i < scored.length; i++) out[i] = scored[i][1];
    return out;
  }

  function hasNonPawnMaterial(st) {
    const b = st.b, us = st.turn;
    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) {
        sq += 7;
        continue;
      }
      const p = b[sq] * us;
      if (p === KNIGHT || p === BISHOP || p === ROOK || p === QUEEN) return true;
    }
    return false;
  }

  function quiesce(st, alpha, beta, ply) {
    nodeCount++;
    if (st.half >= 100) return 0;
    const standPat = evaluateForSideToMove(st);

    if (ply > 30) return standPat;
    if (inCheck(st)) {
      if (ply > 48) return standPat;
      return negamax(st, 1, alpha, beta, ply, false);
    }
    if (standPat >= beta) return standPat;
    if (standPat > alpha) alpha = standPat;

    const us = st.turn;
    const moves = genMoves(st, true);
    for (const move of orderMoves(st, moves, 0, MAX_PLY - 1)) {
      const next = makeMove(st, move);
      if (isAttacked(next.b, us === 1 ? next.wk : next.bk, -us)) continue;
      const score = -quiesce(next, -beta, -alpha, ply + 1);
      if (score >= beta) return score;
      if (score > alpha) alpha = score;
    }
    return alpha;
  }

  function negamax(st, depth, alpha, beta, ply, pv) {
    if ((++nodeCount & 1023) === 0 && Date.now() > deadline) {
      aborted = true;
      return 0;
    }
    if (aborted) return 0;
    if (st.half >= 100) return 0;

    const inChk = inCheck(st);
    if (depth <= 0) return quiesce(st, alpha, beta, ply);

    const probe = ttProbe(st, depth, alpha, beta, ply);
    if (probe && probe.usable && probe.depth >= depth) return probe.score;
    const ttMove = probe ? probe.move : 0;

    if (!pv && !inChk && depth >= 3 && hasNonPawnMaterial(st)) {
      const reduction = depth > 6 ? 3 : 2;
      const score = -negamax(makeNull(st), depth - 1 - reduction, -beta, -beta + 1, ply + 1, false);
      if (aborted) return 0;
      if (score >= beta) return beta;
    }

    const us = st.turn;
    const moves = orderMoves(st, genMoves(st, false), ttMove, ply);
    let legal = 0;
    let best = -INF;
    let bestMove = 0;
    const alphaOrig = alpha;

    for (const move of moves) {
      const next = makeMove(st, move);
      if (isAttacked(next.b, us === 1 ? next.wk : next.bk, -us)) continue;
      legal++;

      const isQuiet = st.b[moveTo(move)] === 0 && movePromo(move) === 0 && !moveIsEnPassant(move);
      let score;

      if (legal === 1) {
        score = -negamax(next, depth - 1, -beta, -alpha, ply + 1, pv);
      } else {
        let reduction = 0;
        if (isQuiet && depth >= 3 && legal > 3 && !inChk) {
          reduction = legal > 9 ? 2 : 1;
          if (pv) reduction = Math.max(0, reduction - 1);
        }
        score = -negamax(next, depth - 1 - reduction, -alpha - 1, -alpha, ply + 1, false);
        if (score > alpha && reduction > 0) {
          score = -negamax(next, depth - 1, -alpha - 1, -alpha, ply + 1, false);
        }
        if (score > alpha && score < beta) {
          score = -negamax(next, depth - 1, -beta, -alpha, ply + 1, pv);
        }
      }
      if (aborted) return 0;

      if (score > best) {
        best = score;
        bestMove = move;
      }
      if (best > alpha) alpha = best;
      if (alpha >= beta) {
        if (isQuiet) {
          if (ply < MAX_PLY) {
            if (killers[ply * 2] !== move) {
              killers[ply * 2 + 1] = killers[ply * 2];
              killers[ply * 2] = move;
            }
          }
          const h = moveFrom(move) * 128 + moveTo(move);
          history[h] += depth * depth;
          if (history[h] > 1 << 20) for (let i = 0; i < history.length; i++) history[i] >>= 1;
        }
        break;
      }
    }

    if (legal === 0) return inChk ? -MATE + ply : 0;

    const flag = best <= alphaOrig ? UPPER : best >= beta ? LOWER : EXACT;
    ttStore(st, depth, best, flag, bestMove, ply);
    return best;
  }

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = arr[i];
      arr[i] = arr[j];
      arr[j] = t;
    }
    return arr;
  }

  /**
   * Iterative deepening at the root. Yields to the event loop between root
   * moves so the page stays responsive, and keeps the last fully searched
   * depth's result.
   */
  async function searchBestMove(st, options) {
    const maxDepth = (options && options.maxDepth) || 6;
    const budgetMs = (options && options.budgetMs) || 1500;

    nodeCount = 0;
    aborted = false;
    deadline = Date.now() + budgetMs;
    killers.fill(0);

    let roots = shuffle(legalMoves(st));
    if (roots.length === 0) return { move: 0, score: 0, depth: 0, nodes: 0 };

    let bestMove = roots[0];
    let bestScore = 0;
    let reachedDepth = 0;
    let sinceYield = Date.now();

    for (let depth = 1; depth <= maxDepth; depth++) {
      const probe = ttProbe(st, depth, -INF, INF, 0);
      const ordered = orderMoves(st, roots, probe ? probe.move : 0, 0);
      let alpha = -INF;
      const beta = INF;
      let localBest = 0;
      let localScore = -INF;

      for (const move of ordered) {
        const score = -negamax(makeMove(st, move), depth - 1, -beta, -alpha, 1, true);
        if (aborted) break;
        if (score > localScore) {
          localScore = score;
          localBest = move;
        }
        if (score > alpha) alpha = score;

        if (Date.now() - sinceYield > 12) {
          await new Promise((resolve) => setTimeout(resolve, 0));
          sinceYield = Date.now();
          if (Date.now() > deadline && depth > 1) aborted = true;
        }
      }

      if (!aborted && localBest) {
        bestMove = localBest;
        bestScore = localScore;
        reachedDepth = depth;
        roots = [bestMove].concat(ordered.filter((m) => m !== bestMove));
        if (Math.abs(bestScore) > MATE_BOUND) break;
      }
      if (aborted || Date.now() > deadline) break;
    }

    aborted = false;
    return { move: bestMove, score: bestScore, depth: reachedDepth, nodes: nodeCount };
  }

  function searchBestMoveSync(st, depth) {
    nodeCount = 0;
    aborted = false;
    deadline = Date.now() + 60000;
    killers.fill(0);
    const roots = orderMoves(st, legalMoves(st), 0, 0);
    if (roots.length === 0) return { move: 0, score: 0, depth: 0 };
    let alpha = -INF;
    let bestMove = roots[0];
    let bestScore = -INF;
    for (const move of roots) {
      const score = -negamax(makeMove(st, move), depth - 1, -INF, -alpha, 1, true);
      if (score > bestScore) {
        bestScore = score;
        bestMove = move;
      }
      if (score > alpha) alpha = score;
    }
    return { move: bestMove, score: bestScore, depth };
  }

  // --- SAN -------------------------------------------------------------------

  function toSan(st, move) {
    const from = moveFrom(move);
    const to = moveTo(move);
    const promo = movePromo(move);
    const piece = st.b[from];
    const type = piece < 0 ? -piece : piece;
    const target = st.b[to];
    const capture = target !== 0 || moveIsEnPassant(move);

    let san;
    if (type === KING && Math.abs(to - from) === 2) {
      san = to > from ? "O-O" : "O-O-O";
    } else if (type === PAWN) {
      san = capture ? squareName(from)[0] + "x" + squareName(to) : squareName(to);
      if (promo) san += "=" + "NBRQ"[promo - KNIGHT];
    } else {
      let disambiguation = "";
      const others = legalMoves(st).filter((m) => {
        if (m === move) return false;
        const otherFrom = moveFrom(m);
        const otherPiece = st.b[otherFrom];
        const otherType = otherPiece < 0 ? -otherPiece : otherPiece;
        return otherType === type && moveTo(m) === to;
      });
      if (others.length > 0) {
        const sameFile = others.some((m) => (moveFrom(m) & 7) === (from & 7));
        const sameRank = others.some((m) => moveFrom(m) >> 4 === from >> 4);
        if (!sameFile) disambiguation = squareName(from)[0];
        else if (!sameRank) disambiguation = squareName(from)[1];
        else disambiguation = squareName(from);
      }
      san = "PNBRQK"[type - 1] + disambiguation + (capture ? "x" : "") + squareName(to);
    }

    const next = makeMove(st, move);
    if (inCheck(next)) san += legalMoves(next).length === 0 ? "#" : "+";
    return san;
  }

  // --- perft (move generator verification) -----------------------------------

  function perft(st, depth) {
    if (depth === 0) return 1;
    const moves = legalMoves(st);
    if (depth === 1) return moves.length;
    let total = 0;
    for (const move of moves) total += perft(makeMove(st, move), depth - 1);
    return total;
  }

  return {
    START_FEN,
    PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING,
    MATE,
    parseFen,
    squareName,
    squareFromName,
    legalMoves,
    genMoves,
    makeMove,
    makeNull,
    inCheck,
    isAttacked,
    evaluate,
    evaluateForSideToMove,
    searchBestMove,
    searchBestMoveSync,
    toSan,
    perft,
    clearTT,
    hashOf,
    moveFrom,
    moveTo,
    movePromo,
  };
});
