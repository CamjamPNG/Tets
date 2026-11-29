/*
 * A small chess engine: 0x88 board, negamax with alpha-beta, quiescence
 * search, MVV-LVA move ordering, iterative deepening and a tapered
 * piece-square-table evaluation.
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
  const INF = 1000000;

  const VALUE = [0, 100, 320, 330, 500, 900, 0];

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
    return {
      b: board,
      turn: parts[1] === "b" ? -1 : 1,
      castling,
      ep,
      half: Number(parts[4] || 0),
      wk,
      bk,
    };
  }

  function squareName(sq) {
    return "abcdefgh"[sq & 7] + String((sq >> 4) + 1);
  }

  function squareFromName(name) {
    const file = name.charCodeAt(0) - 97;
    const rank = name.charCodeAt(1) - 49;
    return rank * 16 + file;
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

    b[to] = piece;
    b[from] = 0;

    let wk = st.wk, bk = st.bk;
    let castling = st.castling;

    if (enPassant) b[to - (us === 1 ? 16 : -16)] = 0;

    if (type === KING) {
      if (to - from === 2) {
        b[to - 1] = b[to + 1];
        b[to + 1] = 0;
      } else if (from - to === 2) {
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

    if (promo) b[to] = promo * us;

    for (let i = 0; i < 2; i++) {
      const sq = i === 0 ? from : to;
      if (sq === 0) castling &= ~2;
      else if (sq === 7) castling &= ~1;
      else if (sq === 112) castling &= ~8;
      else if (sq === 119) castling &= ~4;
    }

    let ep = -1;
    if (type === PAWN && Math.abs(to - from) === 32) ep = from + (us === 1 ? 16 : -16);

    const resetClock = type === PAWN || captured !== 0 || enPassant;
    return {
      b,
      turn: -us,
      castling,
      ep,
      half: resetClock ? 0 : st.half + 1,
      wk,
      bk,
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

  function evaluate(st) {
    const b = st.b;
    let score = 0;
    let phaseMaterial = 0;

    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) {
        sq += 7;
        continue;
      }
      const piece = b[sq];
      if (piece === 0) continue;
      const type = piece < 0 ? -piece : piece;
      if (type !== KING && type !== PAWN) phaseMaterial += VALUE[type];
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
    return score;
  }

  function evaluateForSideToMove(st) {
    return evaluate(st) * st.turn;
  }

  // --- search ----------------------------------------------------------------

  function scoreMove(st, move) {
    const b = st.b;
    const to = moveTo(move);
    const from = moveFrom(move);
    const victim = b[to];
    const attacker = b[from];
    const promo = movePromo(move);
    let s = 0;
    if (victim !== 0) {
      const v = VALUE[victim < 0 ? -victim : victim];
      const a = VALUE[attacker < 0 ? -attacker : attacker];
      s += 1000000 + v * 16 - a;
    }
    if (moveIsEnPassant(move)) s += 1000000 + VALUE[PAWN] * 16 - VALUE[PAWN];
    if (promo) s += 900000 + VALUE[promo];
    return s;
  }

  function orderMoves(st, moves) {
    const scored = moves.map((m) => [scoreMove(st, m), m]);
    scored.sort((a, b) => b[0] - a[0]);
    return scored.map((x) => x[1]);
  }

  function quiesce(st, alpha, beta, ply) {
    if (st.half >= 100) return 0;
    const standPat = evaluateForSideToMove(st);

    if (ply > 24) return standPat;
    if (inCheck(st)) {
      if (ply > 40) return standPat;
      return negamax(st, 1, alpha, beta, ply);
    }
    if (standPat >= beta) return standPat;
    if (standPat > alpha) alpha = standPat;

    const us = st.turn;
    for (const move of orderMoves(st, genMoves(st, true))) {
      const next = makeMove(st, move);
      if (isAttacked(next.b, us === 1 ? next.wk : next.bk, -us)) continue;
      const score = -quiesce(next, -beta, -alpha, ply + 1);
      if (score >= beta) return score;
      if (score > alpha) alpha = score;
    }
    return alpha;
  }

  function negamax(st, depth, alpha, beta, ply) {
    if (st.half >= 100) return 0;
    if (depth <= 0) return quiesce(st, alpha, beta, ply);

    const us = st.turn;
    let legal = 0;
    let best = -INF;

    for (const move of orderMoves(st, genMoves(st, false))) {
      const next = makeMove(st, move);
      if (isAttacked(next.b, us === 1 ? next.wk : next.bk, -us)) continue;
      legal++;
      const score = -negamax(next, depth - 1, -beta, -alpha, ply + 1);
      if (score > best) best = score;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }

    if (legal === 0) return inCheck(st) ? -MATE + ply : 0;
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
    const maxDepth = (options && options.maxDepth) || 5;
    const budgetMs = (options && options.budgetMs) || 1500;
    const start = Date.now();

    let roots = shuffle(legalMoves(st));
    if (roots.length === 0) return { move: 0, score: 0, depth: 0, nodes: 0 };

    let bestMove = roots[0];
    let bestScore = 0;
    let reachedDepth = 0;
    let nodes = 0;
    let sinceYield = Date.now();

    for (let depth = 1; depth <= maxDepth; depth++) {
      const ordered = orderMoves(st, roots);
      let alpha = -INF;
      const beta = INF;
      let localBest = ordered[0];
      let localScore = -INF;
      let completed = true;

      for (const move of ordered) {
        const next = makeMove(st, move);
        nodes++;
        const score = -negamax(next, depth - 1, -beta, -alpha, 1);
        if (score > localScore) {
          localScore = score;
          localBest = move;
        }
        if (score > alpha) alpha = score;

        if (Date.now() - sinceYield > 12) {
          await new Promise((resolve) => setTimeout(resolve, 0));
          sinceYield = Date.now();
          if (Date.now() - start > budgetMs && depth > 1) {
            completed = false;
            break;
          }
        }
      }

      if (completed) {
        bestMove = localBest;
        bestScore = localScore;
        reachedDepth = depth;
        roots = [bestMove].concat(ordered.filter((m) => m !== bestMove));
        if (Math.abs(bestScore) > MATE - 1000) break;
      }
      if (Date.now() - start > budgetMs) break;
    }

    return { move: bestMove, score: bestScore, depth: reachedDepth, nodes };
  }

  function searchBestMoveSync(st, depth) {
    const roots = orderMoves(st, legalMoves(st));
    if (roots.length === 0) return { move: 0, score: 0, depth: 0 };
    let alpha = -INF;
    let bestMove = roots[0];
    let bestScore = -INF;
    for (const move of roots) {
      const score = -negamax(makeMove(st, move), depth - 1, -INF, -alpha, 1);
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
    inCheck,
    isAttacked,
    evaluate,
    evaluateForSideToMove,
    searchBestMove,
    searchBestMoveSync,
    toSan,
    perft,
    moveFrom,
    moveTo,
    movePromo,
  };
});
