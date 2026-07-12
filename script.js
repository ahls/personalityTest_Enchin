(function () {
  const { ALL_QUESTIONS, CHARACTERS, UI } = window.QUIZ_DATA;

  const NUM_QUESTIONS_ASKED = 8;
  const BUTTON_COLORS_STROKES = ["#4C7FC9", "#2C5A9E", "#6FA8DC", "#8AA6D6", "#5A7FB8"];
  const AXIS_SCALE = 0.33;

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function nearestCharacterKey(axis1, axis2) {
    const nx = axis1 / AXIS_SCALE;
    const ny = axis2 / AXIS_SCALE;
    let bestKey = null;
    let bestDist = Infinity;
    for (const key in CHARACTERS) {
      const [cx, cy] = CHARACTERS[key].coord;
      const dx = nx - cx;
      const dy = ny - cy;
      const dist = dx * dx + dy * dy;
      console.log(`Checking character ${key}: dist=${dist}`);
      if (dist < bestDist) { bestDist = dist; bestKey = key; }
    }
    return bestKey;
  }

  const state = {
    screen: "intro", // intro | question | result
    lang: "ko",
    questions: [],
    remainingPool: [],
    qIndex: 0,
    axis1: 0,
    axis2: 0,
    answered: 0,
    phase: "visible" // visible | entering | leaving
  };

  // DOM refs
  const el = (id) => document.getElementById(id);
  const langBtn = el("lang-btn");
  const introScreen = el("intro-screen");
  const questionScreen = el("question-screen");
  const resultScreen = el("result-screen");

  const badge = el("badge");
  const introTitle = el("intro-title");
  const introSub = el("intro-sub");
  const startBtn = el("start-btn");
  const footnote = el("footnote");

  const progressRow = el("progress-row");
  const qCounter = el("q-counter");
  const diffBtn = el("diff-btn");
  const qAnim = el("q-anim");
  const qText = el("q-text");
  const qResponses = el("q-responses");

  const resultBadge = el("result-badge");
  const resultName = el("result-name");
  const resultSub = el("result-sub");
  const portraitSlot = el("portrait-slot");
  const resultQuote = el("result-quote");
  const resultTraits = el("result-traits");
  const resultAbout = el("result-about");
  const matchLabel = el("match-label");
  const matchValue = el("match-value");
  const hardLabel = el("hard-label");
  const hardValue = el("hard-value");
  const restartBtn = el("restart-btn");
  const debug = false;
  function t() { return UI[state.lang]; }

  // debug panel (bottom-right score viewer + xy graph)
  const debugContainer = document.createElement("div");
  debugContainer.id = "debug-container";
  debugContainer.style.cssText = [
    "position:fixed", "right:12px", "bottom:12px", "z-index:9999",
    "display:flex", "flex-direction:column", "align-items:flex-end", "gap:8px",
    "pointer-events:none", "user-select:none"
  ].join(";");

  const debugGraph = document.createElement("canvas");
  debugGraph.id = "debug-graph";
  debugGraph.width = 220;
  debugGraph.height = 220;
  debugGraph.style.cssText = [
    "background:rgba(20,20,20,0.85)", "border-radius:8px",
    "box-shadow:0 2px 10px rgba(0,0,0,0.35)"
  ].join(";");
  const graphCtx = debugGraph.getContext("2d");

  const debugPanel = document.createElement("div");
  debugPanel.id = "debug-panel";
  debugPanel.style.cssText = [
    "background:rgba(20,20,20,0.85)", "color:#7CFC93",
    "font:12px/1.5 monospace", "padding:10px 12px", "border-radius:8px",
    "box-shadow:0 2px 10px rgba(0,0,0,0.35)", "white-space:pre"
  ].join(";");

  debugContainer.appendChild(debugGraph);
  debugContainer.appendChild(debugPanel);
  document.body.appendChild(debugContainer);

  const GRAPH_RANGE = 110; // coord space shown: -110..110 on both axes
  const GRAPH_PAD = 22;

  function graphMapX(x) {
    return GRAPH_PAD + (x + GRAPH_RANGE) / (GRAPH_RANGE * 2) * (debugGraph.width - GRAPH_PAD * 2);
  }
  function graphMapY(y) {
    return GRAPH_PAD + (GRAPH_RANGE - y) / (GRAPH_RANGE * 2) * (debugGraph.height - GRAPH_PAD * 2);
  }

  function renderDebugGraph(nearestKey, px, py) {
    const ctx = graphCtx;
    const w = debugGraph.width, h = debugGraph.height;
    ctx.clearRect(0, 0, w, h);

    // axes
    ctx.strokeStyle = "rgba(255,255,255,0.25)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(graphMapX(-GRAPH_RANGE), graphMapY(0));
    ctx.lineTo(graphMapX(GRAPH_RANGE), graphMapY(0));
    ctx.moveTo(graphMapX(0), graphMapY(-GRAPH_RANGE));
    ctx.lineTo(graphMapX(0), graphMapY(GRAPH_RANGE));
    ctx.stroke();

    // character dots + labels
    ctx.font = "9px monospace";
    ctx.textAlign = "center";
    for (const key in CHARACTERS) {
      const c = CHARACTERS[key];
      const [cx, cy] = c.coord;
      const gx = graphMapX(cx), gy = graphMapY(cy);

      if (key === nearestKey) {
        ctx.beginPath();
        ctx.arc(gx, gy, 8, 0, Math.PI * 2);
        ctx.strokeStyle = "#7CFC93";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(gx, gy, 4, 0, Math.PI * 2);
      ctx.fillStyle = c.accent || "#ccc";
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.5)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = "#ddd";
      ctx.fillText(c.name, gx, gy - 8);
    }

    // player position marker
    const gpx = graphMapX(px), gpy = graphMapY(py);
    ctx.strokeStyle = "#FF5C5C";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(gpx - 6, gpy);
    ctx.lineTo(gpx + 6, gpy);
    ctx.moveTo(gpx, gpy - 6);
    ctx.lineTo(gpx, gpy + 6);
    ctx.stroke();
  }

  function renderDebugPanel() {
    const key = nearestCharacterKey(state.axis1, state.axis2);
    const px = state.axis1 / AXIS_SCALE;
    const py = state.axis2 / AXIS_SCALE;

    renderDebugGraph(key, px, py);

    debugPanel.textContent =
      "screen: " + state.screen + "\n" +
      "q: " + (state.qIndex + 1) + " / " + NUM_QUESTIONS_ASKED + " (answered " + state.answered + ")\n" +
      "axis1: " + state.axis1 + "\n" +
      "axis2: " + state.axis2 + "\n" +
      "nearest: " + key;
  }

  function render() {
    const T = t();

    // language toggle label
    langBtn.textContent = T.toggleTo;

    // screen visibility
    introScreen.classList.toggle("hidden", state.screen !== "intro");
    questionScreen.classList.toggle("hidden", state.screen !== "question");
    resultScreen.classList.toggle("hidden", state.screen !== "result");

    if (state.screen === "intro") renderIntro(T);
    if (state.screen === "question") renderQuestion(T);
    if (state.screen === "result") renderResult(T);

    if (debug)
    {
    renderDebugPanel();
  }}

  function renderIntro(T) {
    badge.textContent = T.badge;
    introTitle.innerHTML = T.introTitle;
    introSub.innerHTML = T.introSubtitle;
    startBtn.textContent = T.startBtn;
    footnote.textContent = T.footnote;
  }

  function renderQuestion(T) {
    const q = state.questions[state.qIndex];
    if (!q) return;
    const qd = q[state.lang];

    qCounter.textContent = (state.qIndex + 1) + " / " + NUM_QUESTIONS_ASKED;

    const noMoreSpares = state.remainingPool.length === 0;
    diffBtn.textContent = T.differentQBtn;
    diffBtn.disabled = noMoreSpares;

    // progress dots
    progressRow.innerHTML = "";
    for (let i = 0; i < NUM_QUESTIONS_ASKED; i++) {
      const dot = document.createElement("div");
      dot.className = "progress-dot";
      dot.style.width = (i === state.qIndex ? 26 : 16) + "px";
      dot.style.background = i < state.qIndex ? "#2C5A9E" : (i === state.qIndex ? "#4C7FC9" : "#BFD9F5");
      progressRow.appendChild(dot);
    }

    qText.textContent = qd.q;

    qResponses.innerHTML = "";
    qd.r.forEach((text, i) => {
      const stroke = BUTTON_COLORS_STROKES[i % BUTTON_COLORS_STROKES.length];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "q-response-btn";
      btn.style.borderLeftColor = stroke;
      btn.addEventListener("mouseenter", () => { btn.style.borderColor = stroke; });
      btn.addEventListener("mouseleave", () => { btn.style.borderColor = ""; btn.style.borderLeftColor = stroke; });
      const span = document.createElement("span");
      span.textContent = text;
      btn.appendChild(span);
      btn.addEventListener("click", () => pickAnswer(q.score[i]));
      qResponses.appendChild(btn);
    });

    // entry/exit animation class
    qAnim.classList.remove("entering", "leaving");
    if (state.phase === "entering") qAnim.classList.add("entering");
    else if (state.phase === "leaving") qAnim.classList.add("leaving");
  }

  function renderResult(T) {
    const key = nearestCharacterKey(state.axis1, state.axis2);
    const c = CHARACTERS[key] || CHARACTERS["mid-mid"];
    const lang = state.lang;
    const primaryName = lang === "ko" ? c.koreanName : c.name;
    const secondaryLine = lang === "ko" ? (c.name + " Type") : (c.koreanName + " · " + c.name + " Type");
    const tint = c.accent + "33";

    resultBadge.textContent = T.resultBadge;
    resultBadge.style.background = c.accent;
    resultBadge.style.borderColor = c.accent;
    resultBadge.style.color = c.chipText;

    resultName.textContent = primaryName;
    resultSub.textContent = secondaryLine;

    portraitSlot.src = c.imgKey;
    portraitSlot.alt = primaryName;
    portraitSlot.parentElement.style.border = "2px solid " + c.accent;
    portraitSlot.parentElement.style.background = tint;

    resultQuote.textContent = "\u201C" + (lang === "ko" ? c.quoteKo : c.quoteEn) + "\u201D";
    resultQuote.style.background = tint;
    resultQuote.style.borderLeft = "4px solid " + c.accent;

    const traits = lang === "ko" ? c.traitsKo : c.traitsEn;
    resultTraits.innerHTML = "";
    traits.forEach((trait) => {
      const chip = document.createElement("span");
      chip.className = "trait-chip";
      chip.textContent = trait;
      chip.style.color = c.accent;
      chip.style.background = tint;
      chip.style.border = "1.5px solid " + c.accent;
      resultTraits.appendChild(chip);
    });

    resultAbout.textContent = lang === "ko" ? c.aboutKo : c.aboutEn;

    matchLabel.textContent = T.matchLabel;
    matchValue.textContent = lang === "ko" ? c.matchKo : c.matchEn;
    hardLabel.textContent = T.hardestLabel;
    hardValue.textContent = lang === "ko" ? c.hardKo : c.hardEn;

    restartBtn.textContent = T.restartBtn;
  }

  function toggleLang() {
    state.lang = state.lang === "ko" ? "en" : "ko";
    render();
  }

  function startTest() {
    const order = shuffle(Array.from({ length: ALL_QUESTIONS.length }, (_, i) => i));
    const selected = order.slice(0, NUM_QUESTIONS_ASKED);
    const remaining = order.slice(NUM_QUESTIONS_ASKED);
    state.questions = selected.map((idx) => ({ idx, ...ALL_QUESTIONS[idx] }));
    state.remainingPool = remaining;
    state.qIndex = 0;
    state.axis1 = 0;
    state.axis2 = 0;
    state.answered = 0;
    state.phase = "entering";
    state.screen = "question";
    render();
    setTimeout(() => { state.phase = "visible"; render(); }, 30);
  }

  function restartTest() {
    state.screen = "intro";
    render();
  }

  function differentQuestion() {
    if (state.phase !== "visible" || state.remainingPool.length === 0) return;
    const pool = state.remainingPool.slice();
    const newIdx = pool.shift();
    const newQuestions = state.questions.slice();
    newQuestions[state.qIndex] = { idx: newIdx, ...ALL_QUESTIONS[newIdx] };
    state.phase = "leaving";
    render();
    setTimeout(() => {
      state.questions = newQuestions;
      state.remainingPool = pool;
      state.phase = "entering";
      render();
      setTimeout(() => { state.phase = "visible"; render(); }, 30);
    }, 250);
  }

  function pickAnswer(scoreArr) {
    if (state.phase !== "visible") return;
    state.phase = "leaving";
    render();
    setTimeout(() => {
      state.axis1 += scoreArr[0];
      state.axis2 += scoreArr[1];
      state.answered += 1;
      if (state.answered >= NUM_QUESTIONS_ASKED) {
        state.screen = "result";
        render();
      } else {
        state.qIndex += 1;
        state.phase = "entering";
        render();
        setTimeout(() => { state.phase = "visible"; render(); }, 30);
      }
    }, 300);
  }

  langBtn.addEventListener("click", toggleLang);
  startBtn.addEventListener("click", startTest);
  restartBtn.addEventListener("click", restartTest);
  diffBtn.addEventListener("click", differentQuestion);

  render();
})();
