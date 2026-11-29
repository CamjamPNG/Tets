(function () {
  "use strict";

  const E = window.ChessEngine;

  const GLYPH = { 1: "\u265F", 2: "\u265E", 3: "\u265D", 4: "\u265C", 5: "\u265B", 6: "\u265A" };
  const LEVELS = {
    easy: { maxDepth: 2, budgetMs: 200 },
    medium: { maxDepth: 12, budgetMs: 700 },
    hard: { maxDepth: 24, budgetMs: 2200 },
  };

  const boardEl = document.getElementById("board");
  const statusEl = document.getElementById("status");
  const detailEl = document.getElementById("detail");
  const evalFillEl = document.getElementById("evalFill");
  const movesEl = document.getElementById("moves");
  const levelEl = document.getElementById("level");
  const promoEl = document.getElementById("promo");
  const promoRowEl = document.getElementById("promoRow");

  const HUMAN = 1;
  const cells = [];

  for (let i = 0; i < 64; i++) {
    const cell = document.createElement("button");
    cell.type = "button";
    cell.className = "sq";
    cell.addEventListener("click", () => onSquareClick(Number(cell.dataset.sq)));
    boardEl.appendChild(cell);
    cells.push(cell);
  }

  let state = E.parseFen(E.START_FEN);
  let history = [];
  let positionKeys = [];
  let legal = [];
  let selected = -1;
  let lastMove = 0;
  let flipped = false;
  let thinking = false;
  let gameOver = "";
  let pendingPromotion = null;

  const sizeBoard = () => {
    boardEl.style.fontSize = (boardEl.clientWidth / 8) * 0.82 + "px";
  };
  new ResizeObserver(sizeBoard).observe(boardEl);

  function visualSquare(index) {
    const file = flipped ? 7 - (index % 8) : index % 8;
    const rank = flipped ? index >> 3 : 7 - (index >> 3);
    return rank * 16 + file;
  }

  function squareKey(st) {
    return Array.from(st.b).join(",") + "|" + st.turn + st.castling + st.ep;
  }

  function repetitionCount() {
    const key = squareKey(state);
    let n = 0;
    for (const k of positionKeys) if (k === key) n++;
    return n;
  }

  function insufficientMaterial() {
    const pieces = [];
    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) {
        sq += 7;
        continue;
      }
      const piece = state.b[sq];
      if (piece === 0) continue;
      const type = piece < 0 ? -piece : piece;
      if (type !== E.KING) pieces.push({ type, dark: piece < 0, light: false, sq });
    }
    if (pieces.length === 0) return true;
    if (pieces.length === 1 && (pieces[0].type === E.KNIGHT || pieces[0].type === E.BISHOP)) return true;
    if (pieces.length === 2) {
      const bishops = pieces.filter((p) => p.type === E.BISHOP);
      if (bishops.length === 2) {
        const color = (b) => ((b.sq >> 4) + (b.sq & 7)) % 2;
        if (color(bishops[0]) === color(bishops[1])) return true;
      }
    }
    return false;
  }

  function updateGameState() {
    legal = E.legalMoves(state);
    gameOver = "";
    if (legal.length === 0) {
      if (E.inCheck(state)) gameOver = state.turn === 1 ? "Checkmate — black wins" : "Checkmate — white wins";
      else gameOver = "Draw by stalemate";
    } else if (state.half >= 100) {
      gameOver = "Draw by fifty-move rule";
    } else if (repetitionCount() >= 3) {
      gameOver = "Draw by repetition";
    } else if (insufficientMaterial()) {
      gameOver = "Draw by insufficient material";
    }
  }

  function renderMoves() {
    movesEl.textContent = "";
    for (let i = 0; i < history.length; i += 2) {
      const row = document.createElement("li");
      const num = document.createElement("span");
      num.className = "num";
      num.textContent = i / 2 + 1 + ".";
      const white = document.createElement("span");
      white.textContent = history[i].san;
      const black = document.createElement("span");
      black.textContent = history[i + 1] ? history[i + 1].san : "";
      row.append(num, white, black);
      movesEl.appendChild(row);
    }
    movesEl.scrollTop = movesEl.scrollHeight;
  }

  function render() {
    sizeBoard();
    const targets = new Map();
    if (selected >= 0) {
      for (const move of legal) {
        if (E.moveFrom(move) === selected) {
          targets.set(E.moveTo(move), state.b[E.moveTo(move)] !== 0 || (E.moveTo(move) === state.ep && Math.abs(state.b[selected]) === E.PAWN));
        }
      }
    }

    const checkSquare = E.inCheck(state) ? (state.turn === 1 ? state.wk : state.bk) : -1;
    const lastFrom = lastMove ? E.moveFrom(lastMove) : -1;
    const lastTo = lastMove ? E.moveTo(lastMove) : -1;

    for (let i = 0; i < 64; i++) {
      const sq = visualSquare(i);
      const cell = cells[i];
      const rank = sq >> 4;
      const file = sq & 7;
      const piece = state.b[sq];

      cell.dataset.sq = sq;
      cell.className =
        "sq " +
        ((rank + file) % 2 === 1 ? "light" : "dark") +
        (sq === selected ? " sel" : "") +
        (sq === lastFrom || sq === lastTo ? " last" : "") +
        (sq === checkSquare ? " check" : "") +
        (selected >= 0 && targets.has(sq) ? (targets.get(sq) ? " capture" : " move") : "");

      cell.textContent = "";
      if (piece !== 0) {
        const glyph = document.createElement("span");
        const type = piece < 0 ? -piece : piece;
        glyph.className = "pc " + (piece > 0 ? "w" : "b");
        glyph.textContent = GLYPH[type];
        cell.appendChild(glyph);
      }

      const visualRow = i >> 3;
      const visualCol = i % 8;
      if (visualRow === 7) {
        const label = document.createElement("span");
        label.className = "coord file";
        label.textContent = "abcdefgh"[file];
        cell.appendChild(label);
      }
      if (visualCol === 0) {
        const label = document.createElement("span");
        label.className = "coord rank";
        label.textContent = String(rank + 1);
        cell.appendChild(label);
      }
    }

    if (gameOver) {
      statusEl.textContent = gameOver;
    } else if (thinking) {
      statusEl.textContent = "Thinking\u2026";
    } else if (state.turn === HUMAN) {
      statusEl.textContent = E.inCheck(state) ? "Your move — you're in check" : "Your move";
    } else {
      statusEl.textContent = "Engine to move";
    }

    const cp = E.evaluate(state);
    const clamped = Math.max(-1000, Math.min(1000, cp));
    evalFillEl.style.width = 50 + clamped / 20 + "%";
    detailEl.textContent = (cp >= 0 ? "+" : "") + (cp / 100).toFixed(2) + "  \u00b7  " + (state.turn === 1 ? "white" : "black") + " to move";

    renderMoves();
  }

  function applyMove(move) {
    const san = E.toSan(state, move);
    history.push({ state, move, san });
    state = E.makeMove(state, move);
    lastMove = move;
    selected = -1;
    positionKeys.push(squareKey(state));
    updateGameState();
  }

  function engineTurn() {
    if (gameOver || state.turn === HUMAN) return;
    thinking = true;
    render();
    const level = LEVELS[levelEl.value] || LEVELS.medium;
    E.searchBestMove(state, level).then((result) => {
      thinking = false;
      if (result.move && !gameOver) applyMove(result.move);
      render();
    });
  }

  function onSquareClick(sq) {
    if (thinking || gameOver || state.turn !== HUMAN) return;

    if (selected >= 0 && sq !== selected) {
      const candidates = legal.filter((m) => E.moveFrom(m) === selected && E.moveTo(m) === sq);
      if (candidates.length === 1) {
        applyMove(candidates[0]);
        render();
        setTimeout(engineTurn, 120);
        return;
      }
      if (candidates.length > 1) {
        askPromotion(candidates);
        return;
      }
    }

    const piece = state.b[sq];
    selected = piece !== 0 && piece > 0 ? sq : -1;
    render();
  }

  function askPromotion(candidates) {
    pendingPromotion = candidates;
    promoRowEl.textContent = "";
    for (const type of [E.QUEEN, E.ROOK, E.BISHOP, E.KNIGHT]) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = GLYPH[type];
      button.addEventListener("click", () => {
        const move = pendingPromotion.find((m) => E.movePromo(m) === type);
        pendingPromotion = null;
        promoEl.hidden = true;
        if (move) {
          applyMove(move);
          render();
          setTimeout(engineTurn, 120);
        }
      });
      promoRowEl.appendChild(button);
    }
    promoEl.hidden = false;
  }

  function newGame() {
    state = E.parseFen(E.START_FEN);
    history = [];
    positionKeys = [squareKey(state)];
    selected = -1;
    lastMove = 0;
    thinking = false;
    gameOver = "";
    pendingPromotion = null;
    promoEl.hidden = true;
    updateGameState();
    render();
  }

  function undo() {
    if (thinking) return;
    let target = history.length;
    while (target > 0 && history[target - 1].state.turn !== HUMAN) target--;
    if (target === 0) return;
    const entry = history[target - 1];
    state = entry.state;
    history = history.slice(0, target - 1);
    positionKeys = positionKeys.slice(0, target - 1);
    lastMove = history.length ? history[history.length - 1].move : 0;
    selected = -1;
    gameOver = "";
    promoEl.hidden = true;
    updateGameState();
    render();
  }

  document.getElementById("new").addEventListener("click", newGame);
  document.getElementById("undo").addEventListener("click", undo);
  document.getElementById("flip").addEventListener("click", () => {
    flipped = !flipped;
    render();
  });
  levelEl.addEventListener("change", () => {
    if (!gameOver && state.turn !== HUMAN) engineTurn();
  });

  newGame();
})();
