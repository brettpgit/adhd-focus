(() => {
  const STORAGE_KEY = "adhd-focus-state-v1";
  const RING_CIRCUMFERENCE = 2 * Math.PI * 92;

  const els = {
    time: document.getElementById("time"),
    phase: document.getElementById("phase"),
    start: document.getElementById("start"),
    pause: document.getElementById("pause"),
    reset: document.getElementById("reset"),
    skip: document.getElementById("skip"),
    ringFg: document.querySelector(".ring-fg"),
    focusMin: document.getElementById("focus-min"),
    shortMin: document.getElementById("short-min"),
    longMin: document.getElementById("long-min"),
    taskInput: document.getElementById("task-input"),
    dots: document.getElementById("dots"),
    completed: document.getElementById("completed"),
  };

  els.ringFg.style.strokeDasharray = `${RING_CIRCUMFERENCE}`;

  const today = new Date().toISOString().slice(0, 10);

  const loaded = (() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
    } catch {
      return {};
    }
  })();

  const state = {
    phase: "focus",
    remainingMs: 25 * 60 * 1000,
    totalMs: 25 * 60 * 1000,
    running: false,
    intervalId: null,
    endAt: null,
    completedToday: loaded.date === today ? loaded.completedToday || 0 : 0,
    cycleCount: loaded.date === today ? loaded.cycleCount || 0 : 0,
    task: loaded.task || "",
  };

  if (state.task) els.taskInput.value = state.task;

  const persist = () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        date: today,
        completedToday: state.completedToday,
        cycleCount: state.cycleCount,
        task: state.task,
      })
    );
  };

  const minutesFor = (phase) => {
    if (phase === "focus") return clampInt(els.focusMin.value, 1, 90, 25);
    if (phase === "short") return clampInt(els.shortMin.value, 1, 30, 5);
    return clampInt(els.longMin.value, 1, 60, 15);
  };

  function clampInt(value, min, max, fallback) {
    const n = parseInt(value, 10);
    if (isNaN(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  const phaseLabel = (p) =>
    p === "focus" ? "Focus" : p === "short" ? "Short break" : "Long break";

  const setPhase = (phase) => {
    state.phase = phase;
    const mins = minutesFor(phase);
    state.totalMs = mins * 60 * 1000;
    state.remainingMs = state.totalMs;
    document.body.classList.toggle("break", phase !== "focus");
    render();
  };

  const formatTime = (ms) => {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const render = () => {
    els.time.textContent = formatTime(state.remainingMs);
    els.phase.textContent = phaseLabel(state.phase);
    const pct = state.totalMs > 0 ? state.remainingMs / state.totalMs : 0;
    els.ringFg.style.strokeDashoffset = `${RING_CIRCUMFERENCE * (1 - pct)}`;
    els.start.disabled = state.running;
    els.pause.disabled = !state.running;
    els.completed.textContent = state.completedToday;
    renderDots();
    document.title = state.running
      ? `${formatTime(state.remainingMs)} — ${phaseLabel(state.phase)}`
      : "Focus — ADHD-friendly timer";
  };

  const renderDots = () => {
    els.dots.innerHTML = "";
    for (let i = 0; i < state.completedToday; i++) {
      const d = document.createElement("span");
      d.className = "dot";
      els.dots.appendChild(d);
    }
  };

  const tick = () => {
    state.remainingMs = state.endAt - Date.now();
    if (state.remainingMs <= 0) {
      state.remainingMs = 0;
      stopInterval();
      onComplete();
      return;
    }
    render();
  };

  const stopInterval = () => {
    if (state.intervalId) {
      clearInterval(state.intervalId);
      state.intervalId = null;
    }
    state.running = false;
  };

  const start = () => {
    if (state.running) return;
    state.running = true;
    state.endAt = Date.now() + state.remainingMs;
    state.intervalId = setInterval(tick, 250);
    render();
  };

  const pause = () => {
    if (!state.running) return;
    state.remainingMs = state.endAt - Date.now();
    stopInterval();
    render();
  };

  const reset = () => {
    stopInterval();
    state.remainingMs = state.totalMs;
    render();
  };

  const skip = () => {
    stopInterval();
    advancePhase(false);
  };

  const advancePhase = (countCompletion) => {
    if (countCompletion && state.phase === "focus") {
      state.completedToday += 1;
      state.cycleCount += 1;
      persist();
    }
    let next;
    if (state.phase === "focus") {
      next = state.cycleCount % 4 === 0 && state.cycleCount > 0 ? "long" : "short";
    } else {
      next = "focus";
    }
    setPhase(next);
  };

  const beep = () => {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.connect(g);
      g.connect(ctx.destination);
      o.type = "sine";
      o.frequency.value = state.phase === "focus" ? 660 : 440;
      g.gain.setValueAtTime(0.0001, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.6);
      o.start();
      o.stop(ctx.currentTime + 0.65);
    } catch {
      // audio not available — ignore
    }
  };

  const notify = () => {
    if (!("Notification" in window)) return;
    if (Notification.permission === "granted") {
      const next =
        state.phase === "focus"
          ? state.cycleCount % 4 === 0 && state.cycleCount > 0
            ? "Long break"
            : "Short break"
          : "Focus";
      new Notification(`${phaseLabel(state.phase)} complete`, {
        body: `Up next: ${next}`,
        silent: false,
      });
    }
  };

  const onComplete = () => {
    beep();
    notify();
    advancePhase(true);
    start();
  };

  els.start.addEventListener("click", start);
  els.pause.addEventListener("click", pause);
  els.reset.addEventListener("click", reset);
  els.skip.addEventListener("click", skip);

  els.taskInput.addEventListener("input", (e) => {
    state.task = e.target.value;
    persist();
  });

  [els.focusMin, els.shortMin, els.longMin].forEach((input) => {
    input.addEventListener("change", () => {
      if (!state.running) {
        state.totalMs = minutesFor(state.phase) * 60 * 1000;
        state.remainingMs = state.totalMs;
        render();
      }
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT") return;
    if (e.code === "Space") {
      e.preventDefault();
      state.running ? pause() : start();
    } else if (e.key.toLowerCase() === "r") {
      reset();
    } else if (e.key.toLowerCase() === "s") {
      skip();
    }
  });

  if ("Notification" in window && Notification.permission === "default") {
    const askOnce = () => {
      Notification.requestPermission();
      els.start.removeEventListener("click", askOnce);
    };
    els.start.addEventListener("click", askOnce);
  }

  render();
})();
