import { practiceRun } from "./game/practice";
import { ruleCards, spotlight } from "./ui/tutorial";
import { placeBalloon } from "./ui/balloon-position";
import { experimentFields, openConditionPicker } from "./ui/experiment-picker";
import "./ui/styles.css";
import { installTouchControls } from "./ui/touch-controls";
import {
  normalPower,
  planCabinPower,
  readCabinPower,
} from "./game/cabin-power";
import { timingGuide } from "./ui/timing-guide";
import { HZ, fallSpeedFactor, occupantCount } from "./physics/clock";
import {
  guideTolerance,
  sliderPosition,
  sliderKg,
  adjustmentKg,
  forceKg,
  forceNewtons,
  displayKg,
  readKg,
  maxForceKg,
} from "./ui/force";
import type { createScene } from "./render/scene";
import {
  createSimulation,
  effectiveRatio,
  getReference,
  totalSeverity,
  severity,
} from "./physics/session";
import {
  clearPoints,
  injuryDeduction,
  FAILURE_PENALTY,
  createRun,
  beginAttempt,
  applyOutcome,
  changeExperiment,
  DEFAULT_EXPERIMENT,
  MIN_FLOOR,
  randomSeed,
  retire,
  scoreTitle,
  STATES,
  validExperiment,
} from "./game/run";
import type { Run, Mode, Experiment, Stage } from "./game/types";
import { GameAudio } from "./audio/events";
import { Recording, restoreRecording, type Simulation, type Frame } from "./replay/record";
import { locales, chooseLanguage, translate } from "./i18n";
import {
  loadSettings,
  firstPracticeStatus,
  read,
  write,
  previousBest,
  recordLocal,
  gameHistory,
} from "./storage/settings";
import {
  recordRunStart,
  submitRunResult,
  fetchTop30,
  detailUrl,
  retryPending,
} from "./integration/lab";
import { createDialoguePicker, dialogueGroup } from "./game/result-dialogue";
import {
  createFallPicker,
  loadFallCatalog,
  type FallCatalog,
} from "./game/fall-dialogue";
import {
  type Shape,
  fallShapes,
  resultShapes,
  paintBalloon,
  spokenText,
} from "./ui/speech-balloon";
import { localVoice, speakLine } from "./audio/spoken-line";
import { createResultSpeech } from "./ui/result-speech";
import { imageCard, shareText } from "./integration/share";
import { createResultImageShare } from "./integration/result-image";
const resultImageShare = createResultImageShare();
import { button, esc, fact, damageView, affectedParts } from "./ui/template";

type Screen = "home" | "prepare" | "live" | "attempt" | "summary" | "replay";
const app = document.querySelector<HTMLElement>("#app")!,
  stageElement = document.querySelector<HTMLElement>("#stage")!,
  ui = document.querySelector<HTMLElement>("#ui")!,
  canvas = document.querySelector<HTMLCanvasElement>("#view")!,
  modal = document.querySelector<HTMLDialogElement>("#modal")!;
const touchControls = installTouchControls();
const settings = loadSettings(),
  audio = new GameAudio();
const pickDialogue = createDialoguePicker();
const resultSpeech = createResultSpeech(
  document.querySelector<HTMLButtonElement>("#resultSpeech")!,
);
let resultLine = "";
let resultGroup: keyof typeof resultShapes = "unhurt";
const pickFall = createFallPicker();
let fallCatalog: FallCatalog | undefined;
let fallSpoken = false;
function prepareFallCatalog() {
  const lang = settings.lang;
  fallCatalog = undefined;
  void loadFallCatalog(lang)
    .then((lines) => {
      if (settings.lang === lang) fallCatalog = lines;
    })
    .catch(() => {}); // The fixed, translated fall cue remains available offline.
}
prepareFallCatalog();
function stopFallVoice() {
  if (fallSpoken) window.speechSynthesis?.cancel();
  fallSpoken = false;
}

const t = (key: string) => translate(settings.lang, key);
const btn = (id: string, key: string, style?: string, disabled = false) =>
  button(id, t(key), style, disabled);
let screen: Screen = "home",
  mode: Mode = "normal",
  experiment = { ...DEFAULT_EXPERIMENT },
  run: Run | undefined;
let practice: Run | undefined;
let practiceStatus = firstPracticeStatus();
let hardSeen = read("hardIntro", false);
type Lesson = "force" | "drop" | "floors" | "pink" | "advice";
let guided = false,
  pendingFloors = false,
  pendingPink = false,
  lesson: Lesson | null = null;
let lessonWarning = false;
let pausedLesson: { step: Lesson; warning: boolean } | undefined;
let arrangeLesson: (() => void) | undefined;
let scene: Awaited<ReturnType<typeof createScene>> | null = null,
  pendingStart = false,
  loadError = false,
  busy = false;
let simulation: Simulation | null = null,
  recording = new Recording(),
  lastFinished: Recording | undefined,
  shown: Frame,
  camera = 0,
  paused = false,
  skipping = false;
let focusJumpWhenReady = false;
let preparationTick = 0;
let introSeconds = 0;
let guide: ReturnType<typeof timingGuide> | undefined;
let lastTime = 0,
  debt = 0,
  replayTick = 0,
  replaySpeed = 1,
  replayPlaying = false,
  finishedRunId: string | undefined,
  best = 0,
  newBest = false,
  receipt = "",
  activePointer: number | null = null;
const get = <E extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as E | null;
const formatForce = (newtons: number) =>
  displayKg(forceKg(newtons)) + " kg";
const input = (id: string) => get<HTMLInputElement>(id)!;
const sceneVolume = (target: Screen) => settings.volume *
  (target === "home" || target === "attempt" || target === "summary" ? .75 : 1);
const save = () => {
  write("settings", settings);
  audio.enabled = settings.sound;
  audio.volume = sceneVolume(screen);
  if (screen === "attempt")
    resultSpeech.setVolume(settings.sound ? sceneVolume(screen) : 0);
};
function saveName(field: HTMLInputElement, composing = false) {
  settings.name = Array.from(field.value).slice(0, 20).join("");
  if (!composing && field.value !== settings.name) field.value = settings.name;
  for (const id of ["name", "homeName"]) {
    const other = get<HTMLInputElement>(id);
    if (other && other !== field) other.value = settings.name;
  }
  save();
}
audio.enabled = settings.sound;
audio.volume = sceneVolume(screen);
function preview(s?: Stage, injury = Array<number>(18).fill(0)): Frame {
  const f = s?.floor ?? 30,
    sim = createSimulation({
      floor: f,
      hardOccupants: s?.hardOccupants,
      injury,
      forceN: 0,
      passengers: s?.passengers ?? [],
    });
  const frame = sim.frame();
  sim.dispose();
  frame.people[0].load = 0;
  return frame;
}
shown = preview();
const sidePanelLayout = window.matchMedia(
  "(min-width:760px) and (min-height:521px) and (orientation:landscape), " +
  "(min-width:1024px) and (orientation:landscape) and (hover:hover) and (pointer:fine)",
);
let replayOrigin: "attempt" | "summary" = "attempt";
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
function shownPower() {
  return readCabinPower(
    recording.power,
    shown.tick,
    shown.floor,
    reducedMotion.matches,
  );
}
const homeFrame = preview();
let danceSeconds = .24, lastDanceFrame = 0;
function draw() {
  if (screen === "home") {
    if (scene) {
      const bounds = canvas.getBoundingClientRect();
      const nav = ui.querySelector(".home-nav")?.getBoundingClientRect();
      const controls = ui.querySelector(".home-content")?.getBoundingClientRect();
      const wide = bounds.width / Math.max(1, bounds.height) >= 1.1;
      const homeArea = nav && controls && bounds.width && bounds.height ? {
        left: Math.max(12, nav.left - bounds.left),
        top: nav.bottom - bounds.top + 12,
        right: wide ? controls.left - bounds.left - 12 : Math.min(bounds.width - 12, nav.right - bounds.left),
        bottom: wide ? bounds.height - 12 : controls.top - bounds.top - 12,
      } : undefined;
      scene.draw(homeFrame, settings.quality, 0, false, normalPower, 0, false, false, danceSeconds, homeArea);
      app.dataset.sceneReady = "true";
    } else delete app.dataset.sceneReady;
    return;
  }
  const flying =
    screen === "replay" || (screen === "live" && introSeconds <= 0);
  const impactAge = (shown.tick - shown.stopTick) / HZ;
  if (flying && !reducedMotion.matches && impactAge >= 0 && impactAge < 0.45) {
    const strength = (1 - impactAge / 0.45) ** 2;
    const x = 5 * strength * Math.sin(impactAge * 66);
    const y = 11 * strength * Math.cos(impactAge * 54);
    canvas.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  } else if (canvas.style.transform) {
    canvas.style.removeProperty("transform");
  }
  if (scene)
    scene.draw(
      shown,
      settings.quality,
      camera,
      flying,
      flying ? shownPower() : normalPower,
      sidePanelLayout.matches && ["prepare", "attempt", "summary"].includes(screen)
        ? Math.max(0, canvas.clientWidth - ui.offsetLeft)
        : 0,
      sidePanelLayout.matches,
      screen === "attempt" || screen === "summary",
    );
  if (scene && (screen === "attempt" || screen === "summary")) {
    const sheet = ui.querySelector<HTMLElement>(".sheet");
    if (sheet) resultImageShare.capture(screen, sheet, canvas, t, (practice ?? run)?.mode ?? mode);
  }
  if (screen === "replay") updateFlightDisplay();
  const balloon = get(screen === "attempt" ? "resultSpeech" : "speech");
  if (scene && balloon && !balloon.hidden) {
    const area = stageElement.getBoundingClientRect();
    const bounds = {
      left: area.left,
      top: area.top,
      right: area.right,
      bottom: area.bottom,
    };
    if (sidePanelLayout.matches && screen === "attempt")
      bounds.right = ui.getBoundingClientRect().left;
    const anchors = scene.anchors();
    // Keep the whole balloon above the rider whenever that band can contain it.
    const aboveHead = anchors.head.top - 5;
    const barBottom = get("gameBar")?.getBoundingClientRect().bottom ?? bounds.top;
    if (screen !== "attempt" && aboveHead - barBottom >= balloon.offsetHeight + 8)
      bounds.bottom = Math.min(bounds.bottom, aboveHead);
    const obstacles = [
      anchors.sign,
      anchors.head,
      ...Array.from(
        document.querySelectorAll(
          "#gameBar,.floor-display,.hud-bottom,#altitude:not([hidden])",
        ),
        (el) => el.getBoundingClientRect(),
      ),
    ];
    if (screen === "attempt" && anchors.body) obstacles.push(anchors.body);
    placeBalloon(balloon, bounds, obstacles, screen === "attempt");
  }
}
function close() {
  arrangeLesson = undefined;
  modal.classList.remove("spotlight");
  modal.removeAttribute("aria-labelledby");
  showPage = undefined;
  if (modal.open) modal.close();
  modal.innerHTML = "";
}
function dialog(title: string, content: string) {
  showPage = undefined;
  if (modal.open) modal.close();
  modal.innerHTML =
    '<div class="stack"><div class="section-title"><h2>' +
    esc(title) +
    "</h2>" +
    button("dismiss", "×", "icon") +
    "</div>" +
    content +
    "</div>";
  get("dismiss")!.setAttribute("aria-label", t("close"));
  modal.showModal();
}
function navigate(next: Screen) {
  if (next !== screen) resultImageShare.clear();
  const checkpoint = history.state?.elevatorShare;
  if (checkpoint && checkpoint.screen !== next) {
    if (checkpoint.tabKey) {
      try { sessionStorage.removeItem(checkpoint.tabKey); } catch { /* Storage may now be disabled. */ }
    }
    const { elevatorShare, ...state } = history.state;
    history.replaceState(state, "");
  }
  if (next === "home" || next === "replay") audio.stopEffects();
  if (screen === "attempt") resultSpeech.hide();
  if (screen === "live") stopFallVoice();
  close();
  if (next !== "prepare" && next !== "live") {
    guide?.dispose();
    guide = undefined;
  }
  if (screen === "home" && next === "prepare" && !history.state?.elevatorGame)
    history.pushState({ elevatorGame: true }, "");
  screen = next;
  audio.volume = sceneVolume(next);
  focusJumpWhenReady = false;
  pausedLesson = undefined;
  paused = false;
  canvas.style.removeProperty("transform");
  activePointer = null;
  window.scrollTo(0, 0);
  app.className =
    next === "live" ? "gameplay" : next === "replay" ? "playback" : "";
  render();
  ui.scrollTop = 0;
  draw();
}
function currentStage() {
  return run!.stages[run!.stageIndex];
}
function currentRow(): import("./game/types").RecordRow | undefined {
  return practice?.history.at(-1) ?? run?.history.at(-1);
}
function options(keys: string[], selected: string) {
  return keys
    .map(
      (k) =>
        '<option value="' +
        k +
        '" ' +
        (k === selected ? "selected" : "") +
        ">" +
        esc(t(k)) +
        "</option>",
    )
    .join("");
}
function readExperiment(): Experiment | null {
  const value = (id: string) => Number(get<HTMLButtonElement>(id)!.value);
  const e = {
    floor: value("expFloor"),
    count: value("expCount"),
    carry: value("carry") === 1,
    initial: value("initial"),
  };
  if (!validExperiment(e)) {
    audio.play("invalid");
    get("expError")!.textContent = t("invalid");
    return null;
  }
  return e;
}
function updateExperiment(next: Experiment) {
  if (!run || !changeExperiment(run, next)) return false;
  const draftForce = input("force").value;
  experiment = next;
  prepare();
  input("force").value = draftForce;
  input("forceRange").value = String(sliderPosition(readKg(draftForce) || 0));
  updateEffective();
  return true;
}
function showExperiment() {
  const e = screen === "home" ? experiment : run!.experiment;
  dialog(
    t("experimentSettings"),
    experimentFields(e, t) +
      btn("saveExperiment", screen === "home" ? "start" : "change", "primary"),
  );
}
function showSettings() {
  dialog(
    t("settings"),
    (screen === "home"
      ? `<label class="inline"><input id="tutorial" type="checkbox" ${settings.tutorial ? "checked" : ""}>${esc(t("tutorial"))}</label><label>${esc(t("optionalName"))}<input id="name" maxlength="40" autocomplete="off" value="${esc(settings.name)}"></label><p class="note">${esc(t(detailUrl("normal") ? "publicNote" : "localOnly"))}</p>`
      : "") +
      '<label class="inline"><input type="checkbox" id="sound" ' +
      (settings.sound ? "checked" : "") +
      ">" +
      t("sound") +
      "</label><label>" +
      t("volume") +
      '<input type="range" id="volume" min="0" max="100" value="' +
      Math.round(settings.volume * 100) +
      '"></label><label>' +
      t("quality") +
      '<select id="quality">' +
      options(["low", "standard"], settings.quality) +
      "</select></label>" +
      (screen === "home" ? btn("history", "history", "ghost") : ""),
  );
}
// Large histories and rankings are read one page at a time in the same dialog.
let showPage: ((index: number) => void) | undefined;
function pagedDialog(
  title: string,
  pages: number,
  body: (page: number) => string,
  first = 0,
) {
  const paint = (page: number) => {
    page = Math.max(0, Math.min(page, pages - 1));
    const controls =
      pages <= 1
        ? ""
        : '<nav class="pager" aria-label="' +
          esc(title) +
          '">' +
          button("previousPage", "◀", "ghost", page === 0) +
          "<span>" +
          (page + 1) +
          " / " +
          pages +
          "</span>" +
          button("nextPage", "▶", "ghost", page === pages - 1) +
          "</nav>";
    dialog(title, body(page) + controls);
    showPage = (delta) => paint(page + delta);
    if (pages > 1) {
      get("previousPage")!.setAttribute(
        "aria-label",
        title + " · " + Math.max(1, page),
      );
      get("nextPage")!.setAttribute(
        "aria-label",
        title + " · " + Math.min(pages, page + 2),
      );
    }
  };
  paint(first);
}
function showHistory() {
  const games = gameHistory();
  pagedDialog(t("history"), Math.max(1, games.length), i => {
    const game = games[i];
    if (!game) return "<p>" + esc(t("empty")) + "</p>";
    const exp = game.mode === "experiment";
    const date = new Date(game.started).toLocaleString(settings.lang);
    return `<strong>${esc(t(game.mode))} · ${esc(t(game.endReason!))}</strong><p class="note">${esc(date)}</p><div class="record-facts">` +
      (exp ? fact(t("attempts"), game.attempts) : fact(t("score"), game.score + " pt")) +
      fact(t("cleared"), game.clears + (exp ? "" : " / 9")) + fact(t("failures"), game.failures) + "</div>";
  });
}

function shareButton() {
  return btn("postToX", "share", "post-to-x");
}

function shareActions() {
  const difficulty = screen !== "home" && mode === "hard" ? "hard" : "normal";
  const url = detailUrl(difficulty) ?? "https://chameleonjp-lab.github.io/chameleonjp_lab/ranking.html?game=elevator_jump&difficulty=" + difficulty;
  return `<div class="share-actions">${shareButton()}<a class="button" id="ranking" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(t("ranking"))}</a></div>`;
}

function editableStat(key: "expFloor" | "expCount", label: string, value: number, offset: number, unit = "") {
  return `<button type="button" class="fact condition-stat" id="inline-${key}" data-condition="${key}" data-offset="${offset}" value="${value}" aria-haspopup="dialog"><small>${esc(t(label))}</small><strong>${value}${unit} <i aria-hidden="true">⌄</i></strong></button>`;
}
function rankingStatus(status: string) {
  return t(
    status === "accepted"
      ? "empty"
      : status === "unavailable"
        ? "unavailable"
        : status === "pending_retry"
          ? "pending"
          : "rejected",
  );
}
let rankPreviewRequest: symbol;
function updateRankPreview(mode: "hard" | "normal") {
  const target = get("rankPreview");
  if (!target) return;
  const request = Symbol();
  rankPreviewRequest = request;
  void fetchTop30(mode)
    .then((value) => {
      if (!target.isConnected || rankPreviewRequest !== request) return;
      const first = value.entries[0];
      target.textContent =
        value.status === "accepted" && first
          ? "#" + first.rank + " · " + first.name + " · " + first.score + " pt"
          : rankingStatus(value.status);
    })
    .catch(() => {
      if (target.isConnected && rankPreviewRequest === request) target.textContent = t("pending");
    });
}
function rankPanel(mode: "hard" | "normal", full: boolean) {
  const url = detailUrl(mode);
  if (full && url) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  const title = t(full ? "ranking" : "top30");
  dialog(
    title,
    '<div id="rankList" aria-live="polite">' + esc(t("loading")) + "</div>",
  );
  const target = get("rankList")!;
  void fetchTop30(mode)
    .then((value) => {
      if (!target.isConnected || !modal.open) return;
      if (value.status === "accepted" && value.entries.length) {
        pagedDialog(
          title,
          Math.ceil(value.entries.length / 4),
          (i) =>
            '<div id="rankList">' +
            value.entries
              .slice(i * 4, i * 4 + 4)
              .map(
                (row) =>
                  '<div class="rankrow"><b>#' +
                  row.rank +
                  "</b><span>" +
                  esc(row.name) +
                  "</span><strong>" +
                  row.score +
                  "</strong></div>",
              )
              .join("") +
            "</div>",
        );
      } else target.textContent = rankingStatus(value.status);
    })
    .catch(() => {
      if (target.isConnected) target.textContent = t("pending");
    });
}
function flightOverlay() {
  return (
    '<div id="altitude" hidden><small>' +
    esc(t("altitude")) +
    '</small><strong></strong></div><div id="speech" role="status" hidden></div>'
  );
}
function updateFlightDisplay() {
  const speech = get("speech"),
    altitude = get("altitude");
  if (!speech || !altitude) return;
  const intro = screen === "live" && introSeconds > 0;
  const age = shown.jumpTick === null ? Infinity : shown.tick - shown.jumpTick;
  const falling = !intro && shown.jumpTick === null && shown.cabinY > 0;
  const cue = falling ? recording.fallCueAt(shown.tick) : undefined;
  const phrase = cue && fallCatalog?.[cue.mood]?.[cue.index];
  let line = "", text = "";
  let shape: Shape = "wavering";
  if (intro) {
    line = "stoppedLine";
    text = t(line);
  } else if (age < HZ) {
    line = "jumpLine";
    text = t(line);
    shape = "angular";
  } else if (falling && (phrase || shown.tick < 3 * HZ)) {
    line = cue?.mood === "opening" || !phrase ? "fallLine" : "fallRemark";
    text = phrase || t("fallLine");
    shape = cue && cue.mood !== "opening" ? fallShapes[cue.mood] : "round";
  }
  if (speech.dataset.line !== line || speech.dataset.phrase !== text) {
    if (screen === "live") stopFallVoice();
    speech.dataset.line = line;
    speech.dataset.phrase = text;
    speech.hidden = !line;
    if (text) paintBalloon(speech, text, shape);
    if (phrase && screen === "live" && settings.sound && settings.volume && !paused && !document.hidden) {
      const voice = localVoice(settings.lang);
      if (voice) {
        speakLine(spokenText(phrase), voice, settings.volume);
        fallSpoken = true;
      }
    }
  }
  const hero = shown.people[0];
  altitude.hidden = !hero.outside;
  if (hero.outside)
    altitude.querySelector("strong")!.textContent =
      (Math.round(hero.y * 10) / 10).toLocaleString(settings.lang) + " m";
}
function forceAdvice(row: NonNullable<ReturnType<typeof currentRow>>) {
  const delta = adjustmentKg(row.trial.forceN, row.trial.reference.forceN);
  return (
    t(row.forceHint) +
    (delta
      ? " (" +
        (delta > 0 ? "+" : "−") +
        displayKg(Math.abs(delta)) +
        " kg)"
      : "")
  );
}
function gauge(value: number | null, left: string, right: string) {
  const position =
    value === null ? null : Math.max(0, Math.min(100, 50 + value * 50));
  return `<div class="advice-gauge" aria-hidden="true"><span>${esc(t(left))}</span><span>${esc(t("centerSide"))}</span><span>${esc(t(right))}</span><i>${position === null ? "" : `<b style="left:${position}%">●</b>`}</i></div>`;
}
function replayMarkers() {
  const frames = recording.frames;
  const jump = frames.at(-1)?.jumpTick;
  // Use the subject's contact clock. A passenger hit or the cabin brake can
  // occur while the subject is still climbing through the shaft.
  const collision = frames.find(
    (f) => f.tick - f.people[0].impactAge >= (jump ?? 0),
  );
  const impact = collision && collision.tick - collision.people[0].impactAge;
  return [
    { key: "jump", tick: jump },
    { key: "impact", tick: impact },
  ].filter((v): v is { key: string; tick: number } => v.tick != null);
}
function render() {
  app.dataset.screen = screen;
  document.documentElement.lang = settings.lang;
  document.title = t("title");
  get("gameBar")?.remove();
  get("shortcuts")?.remove();
  const keys: Partial<Record<Screen, string[][]>> = {
    prepare: [["Enter", "drop"]],
    live: [
      ["Space", "jump"],
      ["Esc", "pause"],
    ],
    replay: [
      ["Space", "play"],
      ["← →", "replay"],
    ],
    attempt: [
      ["Enter", "next"],
      ["R", "replay"],
    ],
    summary: recording.frames.length
      ? [
          ["Enter", "again"],
          ["R", "replay"],
        ]
      : [["Enter", "again"]],
  };
  if (keys[screen])
    app.insertAdjacentHTML(
      "beforeend",
      `<aside id="shortcuts">${keys[screen]!.map(([key, label]) => `<span><kbd>${key}</kbd> ${esc(t(label))}</span>`).join("")}</aside>`,
    );
  if (screen === "home") {
    ui.innerHTML = `<section class="home sheet"><nav class="home-nav">${button("language", "🌏language")}${button("settings", "⚙ " + t("settings"), "ghost")}</nav>
      <div class="home-content"><header><h1>${esc(t("title"))}</h1><p class="sub">${esc(t("tagline"))}</p></header>
      ${
        pendingStart
          ? `<p role="status">${esc(t("loading"))}…</p>`
          : `<input id="homeName" class="home-name" type="text" maxlength="40" autocomplete="off" enterkeyhint="done" aria-label="${esc(t("optionalName"))}" placeholder="${esc(t("optionalName"))}" value="${esc(settings.name)}">
        ${detailUrl("normal") ? `<p class="note">${esc(t("publicNote"))}</p>` : ""}
        <div class="mode-cards">${(
              ["normal", "hard"] as const
            )
              .map(
                (m) =>
                  `<button data-mode="${m}"><strong>${esc(t(m))}</strong><span>${esc(t(m + "Card"))}</span></button>`,
              )
              .join("")}</div>
        <div class="home-secondary-actions"><button type="button" data-mode="experiment">${esc(t("experiment"))}</button>${btn("guide", "guide", "ghost")}</div>
        ${shareActions()}`
      }
      ${loadError ? `<p role="alert">${esc(t("renderError"))}</p>${btn("recover", "reload")}` : ""}</div></section>`;
    draw();
    return;
  }
  if (!run) return;
  const r = run,
    stage = currentStage(),
    row = currentRow();
  if (screen !== "summary") {
    const played = screen === "attempt" || screen === "replay";
    const index = played && row ? row.trial.stage.index : stage.index;
    const stageLabel =
      r.mode === "experiment"
        ? t("experiment") +
          " · " +
          t("attempt") +
          " " +
          (r.history.length + (played ? 0 : 1))
        : t("stage") + " " + (index + 1) + "/9";
    const left = Math.max(0, 3 - r.failures);
    app.insertAdjacentHTML(
      "afterbegin",
      `<header id="gameBar"><strong>${practice ? esc(t("practice")) + " · " : ""}${esc(stageLabel)}</strong>
      ${r.mode === "experiment" ? "" : `<span class="hearts" role="img" aria-label="${esc(t("chances"))} ${left}">${"♥".repeat(left)}${"♡".repeat(3 - left)}</span>`}
      ${btn("pause", "pause", "ghost")}</header>`,
    );
  }
  if (screen === "prepare") {
    const refKg = forceKg(
      getReference(stage.floor, r.entry, occupantCount(stage)).forceN,
    );
    ui.innerHTML =
      '<section class="sheet"><div class="stats">' +
      (r.mode === "experiment"
        ? editableStat("expFloor", "entryFloor", stage.floor, MIN_FLOOR, " F") + editableStat("expCount", "occupants", occupantCount(stage), 1)
        : fact(t("entryFloor"), stage.floor + " F") + fact(t("occupants"), occupantCount(stage))) +
      (occupantCount(stage) > 1
        ? fact(
            t("fallSpeed") + " · " + t("fasterSolo"),
            "×" +
              fallSpeedFactor(occupantCount(stage)).toLocaleString(
                settings.lang,
              ),
          )
        : "") +
      "</div>" +
      '<div class="row"><span class="note">' +
      t("body") +
      "</span><strong>" +
      t(STATES[totalSeverity(r.entry)]) +
      "</strong></div>" +
      (stage.passengers.length
        ? '<p class="note">' +
          stage.passengers
            .map(
              (p, i) =>
                t("passenger") +
                " " +
                (i + 1) +
                " · " +
                Math.round(p.heightM * 100) +
                " cm / " +
                p.massKg +
                " kg",
            )
            .join("　") +
          "</p>"
        : "") +
      "<label>" +
      t("force") +
      '<span class="force-row"><input id="force" type="text" inputmode="numeric" autocomplete="off" value="' +
      displayKg(forceKg(settings.force)) +
      '"><b title="' +
      esc(t("forceUnit")) +
      '">Kg</b></span></label>' +
      `<label class="force-scale"><small>${esc(t("rangeHint"))}</small><input id="forceRange" type="range" min="0" max="100" step="0.01"
        value="${sliderPosition(forceKg(settings.force))}" style="--lo:${sliderPosition(refKg * (1 - guideTolerance))}%;--hi:${sliderPosition(refKg * (1 + guideTolerance))}%"></label>
      <p class="note" id="effective"></p><p class="error" id="forceError" role="alert"></p>` +
      btn("drop", "drop", "primary", !scene) +
      (r.mode === "experiment"
        ? '<p class="note">' +
          t(
            getReference(stage.floor, r.entry, occupantCount(stage))
              .survivalReachable
              ? "candidate"
              : "noCandidate",
          ) +
          "</p>" +
          btn("editExperiment", "experimentSettings")
        : "") +
      "</section>";
    updateEffective();
    return;
  }
  if (screen === "live") {
    ui.innerHTML =
      '<div class="hud-top"><div class="floor-display"><small>' +
      t("floor") +
      '</small><strong id="floor">' +
      shown.floor +
      ' F</strong><span class="floor-track" aria-hidden="true"><i id="floorBand"></i></span></div>' +
      "</div>" +
      flightOverlay() +
      '<div class="hud-bottom"><span class="hud-hint" id="phase">' +
      t("inFlight") +
      "</span>" +
      `<button type="button" id="jump" class="primary">${esc(t("jump"))} <kbd>Space</kbd></button>` +
      btn("skip", "skip", "primary") +
      "</div>";
    updateHud();
    return;
  }
  if (screen === "replay") {
    const last = recording.frames.at(-1)?.tick ?? 0;
    ui.innerHTML =
      '<div class="hud-top"><span class="floor-display">' +
      t("replay") +
      "</span>" +
      btn("back", "back") +
      "</div>" +
      flightOverlay() +
      `<div class="hud-bottom"><div class="timeline"><div class="markers">${replayMarkers()
        .map(
          (m) =>
            `<button data-marker="${m.tick}" style="--point:${(100 * m.tick) / Math.max(1, last)}%">${esc(t(m.key))}</button>`,
        )
        .join("")}</div>
      <input id="seek" aria-label="${esc(t("replay"))}" type="range" min="0" max="${last}" value="${replayTick}"></div><div class="row">` +
      btn("replayPlay", replayPlaying ? "pause" : "play") +
      `<div class="speeds">${[1, 0.5, 0.1].map((v) => `<button data-speed="${v}" aria-pressed="${v === replaySpeed}">${v}×</button>`).join("")}</div>` +
      button(
        "camera",
        t("camera") + " · " + t(["viewWide", "viewSide", "viewClose"][camera]),
      ) +
      btn("picture", "saveImage") +
      "</div></div>";
    updateFlightDisplay();
    return;
  }
  if (screen === "attempt" && row) {
    const { outcome: o } = row;
    const cause = o.cause === "floor" ? "floorHit" : o.cause;
    const injuryGrade = severity(o.newDamage);
    const penalty =
      !practice && o.alive ? injuryDeduction(r.mode, injuryGrade) : 0;
    const grade = ["MISS", "BAD", "GOOD", "GREAT", "PERFECT"][
      row.timingPoints / 100
    ];
    ui.innerHTML =
      '<section class="sheet"><div class="kicker">' +
      t("attemptResult") +
      (r.mode === "experiment" ? " · " + t("reference") : "") +
      " / " +
      row.trial.stage.floor +
      ' F</div><div class="trial-title" data-alive="' +
      o.alive +
      '"><strong>' +
      t(o.alive ? "survived" : "failed") +
      "</strong><span>" +
      (practice ? 0 : row.score) +
      ` pt</span></div>${practice ? `<strong>${esc(t("practiceDone"))}</strong>` : ""}<section class="advice"><dl class="result-notes"><dt>${esc(t("timing"))}</dt><dd>${grade} · ${esc(t(row.timingHint))}
        ${gauge(o.timingErrorTicks === null ? null : o.timingErrorTicks / 48, "earlySide", "lateSide")}</dd><dt>${esc(t("force"))}</dt>
        <dd class="force-advice">${esc(forceAdvice(row))}${gauge(row.trial.forceN / Math.max(1, row.trial.reference.forceN) - 1, "weakSide", "strongSide")}</dd></dl></section>` +
      '<div class="actions">' +
      btn(
        "advance",
        practice
          ? "continueStep"
          : r.endReason
            ? "finish"
            : r.mode === "experiment"
              ? "nextTrial"
              : o.alive
                ? "next"
                : "retry",
        "primary",
      ) +
      "</div>" +
      '<div class="stats">' +
      fact(
        t("newInjury") + (penalty ? " (−" + penalty + " pt)" : ""),
        t(o.alive ? STATES[injuryGrade] : "dead"),
      ) +
      "</div>" +
      damageView(t, o.injuryAfter, o.alive) +
      `<details class="numbers"><summary>${esc(t("records"))}</summary><div class="stats">${fact(t("force"), formatForce(row.trial.forceN))}
      ${row.trial.effectiveForceN !== row.trial.forceN ? fact(t("injuredForce"), formatForce(row.trial.effectiveForceN)) : ""}</div>
      ${o.escapedRoof ? "<strong>" + esc(t("breach")) + "</strong>" : ""}<dl class="result-notes"><dt>${esc(t("cause"))}</dt><dd>${esc(t(cause))}</dd></dl></details><div class="actions">` +
      btn("watch", "replay") +
      shareButton() +
      btn("highlight", "highlight", "ghost") +
      (r.mode === "experiment"
        ? btn("endExperiment", "finish", "ghost")
        : btn("retire", "retire", "ghost")) +
      "</div></section>";
    return;
  }
  if (screen === "summary") {
    const exp = r.mode === "experiment",
      lastRow = currentRow(),
      inj = lastRow?.outcome.injuryAfter ?? r.entry;
    const injuryLoss = r.history.reduce(
      (sum, row) =>
        sum + (row.outcome.alive ? clearPoints(r.mode) - row.score : 0),
      0,
    );
    ui.innerHTML =
      '<section class="sheet"><div class="kicker">' +
      esc(t(exp ? "experimentHistory" : "summary")) +
      " / " +
      esc(t(r.mode)) +
      "</div><h1>" +
      t(r.endReason ?? "retired") +
      '</h1><div class="trial-title"><strong>' +
      (exp ? r.history.length : r.score) +
      "</strong><span>" +
      esc(exp ? t("attempts") : "pt · " + t(scoreTitle(r.score, r.mode))) +
      '</span></div><div class="actions">' +
      btn("again", "again", "primary") +
      btn("home", "home") +
      shareActions() +
      '</div><div class="stats">' +
      fact(t("cleared"), r.clears + (exp ? "" : " / 9")) +
      fact(t("failures"), r.failures) +
      (lastRow ? fact(t("entryFloor"), lastRow.trial.stage.floor + " F") : "") +
      (!exp && lastRow
        ? fact(t("stage"), lastRow.trial.stage.index + 1 + " / 9")
        : "") +
      (exp ? "" : fact(t("best"), best + " pt")) +
      "</div>" +
      (exp
        ? ""
        : '<div class="note">' +
          esc(t("injuryDeduction")) +
          " " +
          -injuryLoss +
          " pt · " +
          esc(t("deduction")) +
          " " +
          -r.failures * FAILURE_PENALTY +
          " pt</div>") +
      damageView(t, inj, lastRow?.outcome.alive ?? true) +
      (r.clears === 9 &&
      !exp &&
      !r.failures &&
      r.history.every((x) => x.outcome.newDamage === 0)
        ? "<strong>" + t("unscathed") + "</strong>"
        : "") +
      '<div class="actions">' +
      (recording.frames.length ? btn("watch", "replay") : "") +
      button("history", t("history") + " (" + gameHistory().length + ")", "ghost") +
      (!exp && detailUrl(r.mode === "hard" ? "hard" : "normal")
        ? btn("showTop", "top30", "ghost")
        : "") +
      "</div>" +
      (exp ? "" : '<p id="receipt" class="note">' + esc(receipt) + "</p>") +
      (exp || !detailUrl(r.mode === "hard" ? "hard" : "normal")
        ? ""
        : '<p class="note" id="rankPreview" aria-live="polite"></p>') +
      "</section>";
    if (!exp) updateRankPreview(r.mode === "hard" ? "hard" : "normal");
  }
}
function updateEffective() {
  const field = get<HTMLInputElement>("force");
  if (!field || !run) return;
  field.style.width = `${Math.max(1, field.value.length)}ch`;
  const n = readKg(field.value);
  input("forceRange").setAttribute(
    "aria-valuetext",
    Number.isFinite(n) ? displayKg(n) + " kg" : "—",
  );
  get("effective")!.textContent =
    Number.isFinite(n) && effectiveRatio(run.entry) < 1
      ? t("injuredForce") +
        " · " +
        formatForce(forceNewtons(n) * effectiveRatio(run.entry))
      : "";
}
function setTutorial(value: boolean, explicit = false) {
  settings.tutorial = value;
  if (explicit && practiceStatus === "available" && !practice) {
    practiceStatus = "declined";
    write("firstPractice", practiceStatus);
  }
  save();
}
function beginLesson(step: Lesson, warning = false) {
  if (!guided) return;
  const source = {
    force: ".force-scale",
    drop: "#drop",
    floors: ".floor-display",
    pink: "#jump",
    advice: ".advice",
  };
  const copy = {
    force: "forceTip",
    drop: "dropTip",
    floors: "floorTip",
    pink: warning ? "noPinkTip" : "pinkTip",
    advice: "adviceTip",
  };
  const target = document.querySelector<HTMLElement>(source[step]);
  if (!target) return;
  if (step === "advice") paused = true;
  else freeze();
  lesson = step;
  lessonWarning = warning;
  draw();
  arrangeLesson = spotlight(
    modal,
    target,
    t(copy[step]),
    t,
    step === "floors" ? () => scene?.anchors().sign : undefined,
  );
}
function finishLesson(skip: boolean) {
  const old = lesson;
  lesson = null;
  close();
  paused = false;
  lastTime = performance.now();
  debt = 0;
  if (skip || old === "advice") {
    guided = false;
    pendingFloors = false;
    pendingPink = false;
    setTutorial(false);
  } else if (old === "force") beginLesson("drop");
  else if (old === "drop") pendingFloors = true;
  else if (old === "floors") pendingPink = true;
  if (old === "pink") get("jump")?.focus({ preventScroll: true });
}
function showRules() {
  dialog(
    t("guide"),
    `<p class="rule-goal">${esc(t("goal"))}</p>` +
      ruleCards(t) +
      `<details><summary>${esc(t("detailsRules"))}</summary><p>${esc(t("instructions"))}</p>
    ${(["normal", "hard", "experiment"] as const).map((m) => `<p><b>${esc(t(m))}</b> · ${esc(t(m + "Note"))}</p>`).join("")}
    <table class="rule-scores"><thead><tr><th>${esc(t("injuries"))}</th><th>${esc(t("normal"))}</th><th>${esc(t("hard"))}</th></tr></thead>
    <tbody>${STATES.map((state, i) => `<tr><th>${esc(t(state))}</th>${(["normal", "hard"] as const).map((m) => `<td>${clearPoints(m) - injuryDeduction(m, i)} pt</td>`).join("")}</tr>`).join("")}
    <tr><th>${esc(t("deduction"))}</th><td>−${FAILURE_PENALTY} pt</td><td>−${FAILURE_PENALTY} pt</td></tr></tbody></table>
    <p>${esc(t("fiction"))}</p></details>
    ${btn("repeatTutorial", "againTutorial")}<output id="guideStatus" aria-live="polite"></output>`,
  );
  const list = modal.querySelector<HTMLElement>(".rule-carousel")!;
  list.onscroll = () => {
    get("cardPage")!.textContent =
      1 + Math.round(list.scrollLeft / list.clientWidth) + " / 4";
  };
}
function start() {
  if (!scene) {
    pendingStart = true;
    render();
    if (!busy) void load();
    return;
  }
  pendingStart = false;
  audio.unlock();
  audio.play("start");
  if (!fallCatalog) prepareFallCatalog();
  run = createRun(mode, settings.name, randomSeed(), experiment);
  lastFinished = undefined;
  guided = mode === "normal" && settings.tutorial;
  practice = practiceRun(run, guided, practiceStatus === "available");
  pendingPink = false;
  pendingFloors = false;
  receipt = "";
  if (!practice) void recordRunStart(run).catch(() => {});
  prepare();
  if (practice) {
    const ref = getReference(currentStage().floor, run.entry, 1);
    // A beginner can see an actual pink window on the demonstration attempt.
    const demoKg = Math.round(forceKg(ref.forceN) / 10) * 10;
    input("force").value = displayKg(demoKg);
    input("forceRange").value = String(sliderPosition(demoKg));
    updateEffective();
  }
  if (guided) beginLesson("force");
}
function prepare() {
  simulation?.dispose();
  simulation = null;
  recording = new Recording();
  camera = 0;
  audio.stopEffects();
  audio.play("crouch");
  preparationTick = 0;
  const stage = currentStage();
  guide?.dispose();
  guide = undefined;
  shown = preview(stage, run!.entry);
  navigate("prepare");
}
function drop() {
  if (!run || run.active || screen !== "prepare" || !scene) return;
  const kg = readKg(input("force").value);
  if (
    !Number.isFinite(kg) ||
    !input("force").validity.valid ||
    kg < 0 ||
    kg > maxForceKg
  ) {
    audio.play("invalid");
    get("forceError")!.textContent = t("invalid");
    return;
  }
  const force = forceNewtons(kg);
  settings.force = force;
  save();
  const trial = beginAttempt(practice ?? run, force);
  guide = timingGuide({
    floor: trial.stage.floor,
    hardOccupants: trial.stage.hardOccupants,
    passengers: trial.stage.passengers,
    effectiveForceN: trial.effectiveForceN,
    injury: trial.entry,
  });
  simulation = createSimulation({
    floor: trial.stage.floor,
    hardOccupants: trial.stage.hardOccupants,
    passengers: trial.stage.passengers,
    forceN: force,
    preparationTicks: 60,
    motionOffset: Math.floor(preparationTick) + HZ,
    injury: trial.entry,
  });
  shown = simulation.frame();
  recording = new Recording(
    planCabinPower(run.seed, trial.stage, run.mode),
    pickFall(shown.stopTick),
  );
  recording.sample(simulation);
  debt = 0;
  introSeconds = 1;
  shown.people[0].load = Math.min(1, preparationTick / 60);
  shown.motionTick = Math.floor(preparationTick);
  lastTime = 0;
  paused = false;
  skipping = false;
  camera = 0;
  audio.unlock();
  audio.play("halt");
  navigate("live");
}
function updateHud() {
  if (screen !== "live" || !simulation) return;
  const done = simulation.inputClosed,
    skip = get<HTMLButtonElement>("skip")!,
    jump = get<HTMLButtonElement>("jump")!;
  jump.hidden = done;
  jump.disabled = introSeconds > 0;
  if (focusJumpWhenReady && !jump.disabled && !done && !paused && !modal.open) {
    focusJumpWhenReady = false;
    jump.focus({ preventScroll: true });
  }
  const cue = !done && !jump.disabled && (guide?.at(shown.tick) ?? false);
  jump.classList.toggle("survival-time", cue);
  if (done) {
    guide?.dispose();
    guide = undefined;
  }
  document
    .querySelector(".floor-display")
    ?.classList.toggle(
      "falling",
      introSeconds <= 0 && shown.cabinY > 0 && shown.tick < 3 * HZ,
    );
  updateFlightDisplay();
  skip.hidden = !done;
  skip.disabled = skipping;
  get("phase")!.textContent = t(
    skipping
      ? "computing"
      : done
        ? "resolving"
        : cue
          ? "timingCue"
          : "inFlight",
  );
  get("phase")!.hidden = introSeconds > 0;
  const floor = get("floor")!;
  floor.parentElement!.classList.toggle(
    "power-cut",
    !shownPower().floorVisible,
  );
  floor.textContent = shown.floor + " F";
  floor.parentElement!.dataset.floor = String(shown.floor);
  const between = shown.cabinY / 3 - Math.max(0, shown.floor - 2);
  get("floorBand")!.style.transform =
    "scaleX(" + Math.max(0, Math.min(1, between)) + ")";
}
function jump() {
  if (
    screen !== "live" ||
    !simulation ||
    simulation.inputClosed ||
    introSeconds > 0 ||
    paused ||
    skipping ||
    modal.open
  )
    return;
  const accepted = simulation.jump() === "accepted";
  audio.play(accepted ? "jump" : "invalid");
  shown = simulation.frame();
  if (accepted) recording.sample(simulation, true);
  updateHud();
}
function skipToResult() {
  if (!simulation?.inputClosed || screen !== "live" || paused || modal.open)
    return;
  audio.play("skip");
  skipping = true;
  canvas.style.removeProperty("transform");
  updateHud();
}
function step() {
  const sim = simulation,
    r = practice ?? run,
    key = r?.active?.key;
  if (!sim || !r || !key) return;
  const terminal = sim.step();
  recording.sample(sim, Boolean(terminal));
  if (!skipping)
    for (const event of sim.stepEvents) {
      if (event !== "jump") audio.play(event);
    }
  if (terminal) {
    shown = sim.frame();
    sim.dispose();
    simulation = null;
    if (terminal.kind === "technical_abort" || terminal.alive === null) {
      applyOutcome(r, key, { kind: "technical_abort" });
      if (r.endReason) {
        summary();
        return;
      }
      prepare();
      dialog(t("technical"), btn("dismissErr", "retry", "primary"));
      return;
    }
    applyOutcome(r, key, {
      ...terminal,
      kind: "settled",
      alive: terminal.alive,
    });
    if (!practice) {
      lastFinished = recording;
      if (r.endReason) saveFinishedRun(r);
    }
    if (r.retiring) {
      summary();
      return;
    }
    audio.volume = sceneVolume("attempt");
    audio.attemptResult(terminal.alive, currentRow()!.timingPoints);
    resultGroup = dialogueGroup(currentRow()!, r.endReason === "allClear");
    resultLine = pickDialogue(resultGroup, settings.lang);
    navigate("attempt");
    showResultLine(true);
    if (practice) {
      practiceStatus = "used";
      write("firstPractice", practiceStatus);
    }
    if (guided) beginLesson("advice");
    return;
  }
}

function showResultLine(autoplay: boolean) {
  paintBalloon(get("resultSpeech")!, resultLine, resultShapes[resultGroup]);
  resultSpeech.show(
    spokenText(resultLine),
    currentRow()?.outcome.alive ? "" : t("beforeImpact"),
    settings.lang,
    settings.sound ? sceneVolume(screen) : 0,
    autoplay,
  );
  draw();
}
function summary() {
  if (!run) return;
  const r = run;
  if (lastFinished) {
    recording = lastFinished;
    shown = recording.frames.at(-1)!;
    camera = 0;
  }
  saveFinishedRun(r);
  audio.volume = sceneVolume("summary");
  audio.summaryResult(
    r.endReason,
    Number(scoreTitle(r.score, r.mode).slice(-1)),
    newBest,
  );
  navigate("summary");
}
function saveFinishedRun(r: Run) {
  if (!r.endReason || finishedRunId === r.id) return;
  finishedRunId = r.id;
  newBest = r.mode !== "experiment" && r.score > previousBest(r);
  best = recordLocal(r);
  if (r.mode !== "experiment")
    void submitRunResult(r)
      .then((res) => {
        if (r !== run) return;
        receipt =
          res.status === "ineligible" || res.status === "unavailable"
            ? ""
            : t(res.status === "pending_retry" ? "pending" : res.status);
        const el = get("receipt");
        if (el) el.textContent = receipt;
        if (res.status === "accepted") updateRankPreview(r.mode === "hard" ? "hard" : "normal");
      })
      .catch(() => {});
}
function tick(now: number) {
  touchControls.flush();
  const quiet = screen === "prepare" || screen === "live" || screen === "replay";
  const silence = paused || (screen === "live" && skipping) || (screen === "replay" && !replayPlaying);
  audio.updateMusic(silence ? null : quiet ? "game" : "menu");
  if (!document.hidden && !paused) {
    const dt = lastTime ? Math.max(0, (now - lastTime) / 1000) : 0;
    if (screen === "home" && scene && !modal.open) {
      danceSeconds += Math.min(dt, .1);
      if (now - lastDanceFrame >= 1000 / 24) {
        lastDanceFrame = now;
        draw();
      }
    } else if (screen === "live" && simulation) {
      if (!skipping && dt > 5) {
        pauseGame();
      } else {
        let elapsed = dt;
        if (introSeconds > 0 && !skipping) {
          const used = Math.min(introSeconds, elapsed);
          introSeconds -= used;
          // Start gravity on the frame that first shows the falling cabin.
          // A slow draw during the warning must not consume the playable fall.
          elapsed = 0;
          if (introSeconds === 0) {
            audio.play("drop");
            if (pendingFloors) {
              pendingFloors = false;
              updateHud();
              beginLesson("floors");
            }
          }
        }
        if (!skipping) debt += elapsed * HZ;
        const count = skipping ? 480 : Math.floor(debt);
        const until = performance.now() + 8;
        for (let i = 0; i < count && simulation && !paused; i++) {
          if (pendingPink && !simulation.inputClosed) {
            const tick = simulation.tick;
            const soon = Array.from({ length: 7 }, (_, j) =>
              guide?.at(tick + j),
            ).some(Boolean);
            if (soon || tick >= shown.stopTick - 18) {
              pendingPink = false;
              shown = simulation.frame();
              updateHud();
              beginLesson("pink", !soon);
              break;
            }
          }
          if (i && skipping && performance.now() > until) break;
          if (!skipping) debt--;
          step();
        }
        // Skipping still records every contact. Avoid rendering thousands of
        // metres of unseen flight while the result is being calculated.
        if (simulation && !skipping) {
          shown = simulation.frame();
          if (introSeconds > 0) {
            shown.motionTick = Math.floor(
              preparationTick + (1 - introSeconds) * HZ,
            );
            shown.people[0].load = Math.min(
              1,
              (preparationTick + (1 - introSeconds) * HZ) / 60,
            );
          }
          updateHud();
          draw();
        }
      }
    } else if (screen === "prepare" && !modal.open) {
      preparationTick += dt * HZ;
      if (preparationTick - shown.motionTick >= 4) {
        shown.motionTick = Math.floor(preparationTick);
        shown.people[0].load = Math.min(1, preparationTick / 60);
        draw();
      }
    } else if (screen === "replay" && replayPlaying) {
      const end = recording.frames.at(-1)?.tick ?? 0;
      const from = replayTick;
      replayTick = Math.min(end, replayTick + dt * 120 * replaySpeed);
      for (const event of recording.eventsBetween(from, replayTick))
        audio.play(event);
      shown = recording.at(replayTick);
      input("seek").value = String(replayTick);
      draw();
      if (replayTick >= end) {
        replayPlaying = false;
        render();
      }
    }
  }
  lastTime = now;
  requestAnimationFrame(tick);
}
function freeze() {
  paused = true;
  resultSpeech.stop();
  stopFallVoice();
  activePointer = null;
  audio.stop();
  audio.play("pause");
}
function pauseGame() {
  if (screen === "home" || screen === "summary") return;
  if (lesson) {
    pausedLesson = { step: lesson, warning: lessonWarning };
    lesson = null;
    close();
  }
  freeze();
  dialog(
    t("pause"),
    '<div class="stack">' +
      btn("resume", "resume", "primary") +
      btn("settings", "settings") +
      btn("guide", "guide") +
      btn("menuRetire", "home", "danger") +
      "</div>",
  );
}
function resume() {
  if (document.hidden) return;
  close();
  paused = false;
  lastTime = performance.now();
  audio.unlock();
  audio.play("resume");
  if (pausedLesson) {
    const { step, warning } = pausedLesson;
    pausedLesson = undefined;
    beginLesson(step, warning);
    return;
  }
  if (screen === "live") {
    const action = get<HTMLButtonElement>(simulation?.inputClosed ? "skip" : "jump");
    focusJumpWhenReady = action?.id === "jump" && action.disabled;
    if (!focusJumpWhenReady) action?.focus({ preventScroll: true });
  }
}
function askRetire() {
  if (screen === "live") {
    paused = true;
    stopFallVoice();
    audio.stop();
    activePointer = null;
  }
  dialog(
    t("retire"),
    "<p>" +
      t("confirmRetire") +
      '</p><div class="actions">' +
      btn("cancelRetire", "cancel") +
      btn("doRetire", "retire", "danger") +
      "</div>",
  );
}
function picture() {
  draw();
  const content = imageCard(
    canvas,
    t("title"),
    screen === "summary" && run
      ? run.mode === "experiment"
        ? t("attempts") + " " + run.history.length
        : t("score") + " " + run.score
      : shownPower().floorVisible
        ? shown.floor + " F"
        : "",
  );
  if (content)
    dialog(
      t("saveImage"),
      '<img src="' +
        content +
        '" alt="' +
        esc(t("title")) +
        '"><a class="button" download="elevator-jump.png" href="' +
        content +
        '">' +
        t("saveImage") +
        "</a>",
    );
}
modal.addEventListener("cancel", (e) => {
  if (lesson) {
    e.preventDefault();
    finishLesson(true);
    return;
  }
  if (paused) {
    e.preventDefault();
    if (get("resume")) resume();
    else pauseGame();
  }
});
document.addEventListener("pointerdown", () => audio.unlock(), {
  capture: true,
  passive: true,
});
document.addEventListener("click", (e) => {
  if ((e.target as HTMLElement).closest("a,summary")) {
    audio.unlock();
    audio.play("click");
  }
  const el = (e.target as HTMLElement).closest<HTMLElement>(
    "button,[data-mode]",
  );
  if (!el || el.hasAttribute("disabled")) return;
  audio.unlock();
  const cues: Record<string, string> = {
    language: "open",
    settings: "open",
    ranking: "open",
    guide: "open",
    history: "open",
    showTop: "open",
    editExperiment: "open",
    watch: "replay",
    replayPlay: "replay",
    dismiss: "back",
    home: "back",
    back: "back",
    retire: "back",
    cancelRetire: "back",
    camera: "select",
    saveExperiment: "select",
    again: "start",
  };
  if (
    !["start", "again", "drop", "jump", "skip", "pause", "resume"].includes(
      el.id,
    )
  )
    audio.play(
      el.dataset.mode || el.dataset.lang
          ? "select"
          : (cues[el.id] ?? "click"),
    );
  if (el.dataset.mode && screen === "home") {
    mode = el.dataset.mode as Mode;
    if (mode === "experiment") showExperiment();
    else if (mode === "hard" && !hardSeen)
      dialog(
        t("hard"),
        `<p>${esc(t("hardNote"))}</p>${btn("startHard", "start", "primary")}`,
      );
    else start();
    return;
  }
  if (el.dataset.lang) {
    settings.lang = chooseLanguage(el.dataset.lang, []);
    prepareFallCatalog();
    save();
    close();
    render();
    return;
  }
  if (el.dataset.condition && screen === "prepare" && run?.mode === "experiment") {
    const field = el.dataset.condition === "expFloor" ? "floor" : "count";
    openConditionPicker(el as HTMLButtonElement, t, value => {
      updateExperiment({ ...run!.experiment, [field]: value });
    });
    return;
  }
  if (el.dataset.marker !== undefined) {
    replayTick = Math.max(0, Number(el.dataset.marker) - HZ * 0.65);
    replayPlaying = true;
    lastTime = performance.now();
    shown = recording.at(replayTick);
    render();
    draw();
    return;
  }
  if (el.dataset.speed) {
    replaySpeed = Number(el.dataset.speed);
    render();
    return;
  }
  switch (el.id) {
    case "postToX": {
      const url = new URL("https://x.com/intent/tweet");
      const result = screen === "home" ? undefined : run;
      const attempt = screen === "attempt" ? currentRow() : undefined;
      if (["attempt", "summary"].includes(screen)) {
        const sheet = ui.querySelector<HTMLElement>(".sheet");
        if (sheet) resultImageShare.activate(t, shareText(t, result?.mode ?? mode, result, attempt, Boolean(practice)), sheet);
        break;
      }
      url.searchParams.set(
        "text",
        shareText(t, result?.mode ?? mode, result, attempt, Boolean(practice)),
      );
      // noopener returns null even on success. Detach the blank page before navigating.
      const tab = window.open("about:blank", "_blank");
      if (tab) {
        tab.opener = null;
        tab.location.replace(url.href);
      } else {
        if (run && (screen === "attempt" || screen === "summary")) {
          // Associate this snapshot with this exact history entry, so a fresh
          // visit to the game never resumes an older result or starts a run.
          const saved = {
            version: 1, screen, run, practice, resultLine, resultGroup, best, newBest, receipt, finishedRunId,
            motionTick: recording.frames[0]?.motionTick ?? 0,
            power: recording.power, fallCues: recording.fallCues,
          };
          try {
            history.replaceState({ ...history.state, elevatorShare: saved }, "");
          } catch {
            // Some browsers cap the size of an individual history entry.
            const tabKey = "elevator-jump:1:share:" + run.id;
            try {
              sessionStorage.setItem(tabKey, JSON.stringify(saved));
              history.replaceState({ ...history.state, elevatorShare: { screen, tabKey } }, "");
            } catch {
              dialog(t("share"), `<p>${esc(t("shareFail"))}</p><textarea id="shareText" readonly aria-label="${esc(t("share"))}">${esc(url.searchParams.get("text"))}</textarea>
                ${btn("copyShare", "copy")}<a class="button" href="${esc(url.href)}" target="_blank" rel="noopener noreferrer">${esc(t("share"))}</a>`);
              modal.querySelector("textarea")!.select();
              break;
            }
          }
        }
        window.location.assign(url.href);
      }
      break;
    }
    case "copyShare": {
      const field = get<HTMLTextAreaElement>("shareText")!;
      field.select();
      const copied = () => { el.textContent = t("copied"); };
      const copySelection = () => {
        field.focus();
        field.select();
        if (document.execCommand("copy")) copied();
      };
      if (navigator.clipboard)
        void navigator.clipboard.writeText(field.value).then(copied, copySelection);
      else copySelection();
      break;
    }
    case "guide":
      showRules();
      break;
    case "cardPrev":
    case "cardNext": {
      const list = modal.querySelector<HTMLElement>(".rule-carousel")!;
      list.scrollBy({
        left: (el.id === "cardNext" ? 1 : -1) * list.clientWidth,
        behavior: reducedMotion.matches ? "instant" : "smooth",
      });
      break;
    }
    case "repeatTutorial":
      setTutorial(true, true);
      get("guideStatus")!.textContent = t("tutorial") + " · " + t("on");
      break;
    case "lessonSkip":
    case "lessonNext":
      finishLesson(el.id === "lessonSkip");
      break;
    case "startHard":
      hardSeen = true;
      write("hardIntro", true);
      close();
      start();
      break;
    case "injuryDetails": {
      const parts = affectedParts(
        currentRow()?.outcome.injuryAfter ?? run!.entry,
      );
      pagedDialog(
        t("injuries"),
        Math.ceil(parts.length / 6),
        (page) =>
          '<ul class="injury-list">' +
          parts
            .slice(page * 6, page * 6 + 6)
            .map((part) => "<li>" + esc(t(part.id)) + "</li>")
            .join("") +
          "</ul>",
      );
      break;
    }
    case "history":
      showHistory();
      break;
    case "showTop":
      rankPanel(mode === "hard" ? "hard" : "normal", false);
      break;
    case "previousPage":
    case "nextPage":
      showPage?.(el.id === "nextPage" ? 1 : -1);
      break;
    case "language":
      dialog(
        "language",
        '<div class="locale-list">' +
          locales
            .map(
              (l) =>
                '<button data-lang="' +
                l.code +
                '" lang="' +
                l.code +
                '" class="' +
                (l.code === settings.lang ? "selected" : "") +
                '">' +
                esc(l.name) +
                "</button>",
            )
            .join("") +
          "</div>",
      );
      break;
    case "settings":
      showSettings();
      break;
    case "expFloor":
    case "expCount":
    case "initial":
    case "carry":
      openConditionPicker(el as HTMLButtonElement, t);
      break;
    case "editExperiment":
      showExperiment();
      break;
    case "saveExperiment": {
      const e = readExperiment();
      if (!e) break;
      if (screen === "prepare" && run) {
        if (!updateExperiment(e)) get("expError")!.textContent = t("invalid");
      } else {
        experiment = e;
        close();
        start();
      }
      break;
    }
    case "recover":
      if (!modal.contains(el)) void load();
      break;
    case "start":
    case "again":
      start();
      break;
    case "drop":
      drop();
      break;
    case "jump":
      if ((e as MouseEvent).detail === 0) jump();
      break;
    case "skip":
      if ((e as MouseEvent).detail === 0) skipToResult();
      break;
    case "pause":
      pauseGame();
      break;
    case "resume":
      resume();
      break;
    case "menuRetire":
    case "retire":
      askRetire();
      break;
    case "doRetire":
      if (screen === "replay" && replayOrigin === "summary") {
        replayPlaying = false;
        shown = recording.frames.at(-1)!;
        camera = 0;
        navigate("summary");
        break;
      }
      if (practice) {
        practice = undefined;
        guided = false;
        lesson = null;
        pendingPink = false;
        pendingFloors = false;
        simulation?.dispose();
        simulation = null;
        run = undefined;
        recording = new Recording();
        shown = preview();
        navigate("home");
        if (history.state?.elevatorGame) history.back();
        break;
      }
      if (run) {
        retire(run);
        if (simulation) {
          introSeconds = 0;
          simulation.closeInput();
          skipping = true;
          resume();
          updateHud();
        } else summary();
      }
      break;
    case "dismiss":
    case "dismissErr":
    case "cancelRetire":
      if (paused && get("resume")) resume();
      else if (paused) pauseGame();
      else close();
      break;
    case "endExperiment":
      if (screen === "attempt" && run?.mode === "experiment") {
        run.endReason = "experimentEnd";
        summary();
      }
      break;
    case "advance":
      if (practice && run) {
        practice = undefined;
        void recordRunStart(run).catch(() => {});
        guided = false;
        prepare();
        break;
      }
      if (run?.endReason) summary();
      else prepare();
      break;
    case "highlight":
    case "watch":
      if (!recording.frames.length) break;
      replayOrigin = screen === "summary" ? "summary" : "attempt";
      replayTick =
        el.id === "highlight"
          ? Math.max(0, (replayMarkers()[0]?.tick ?? 0) - HZ * 0.65)
          : 0;
      replaySpeed = 1;
      replayPlaying = true;
      shown = recording.at(replayTick);
      navigate("replay");
      break;
    case "back":
      replayPlaying = false;
      shown = recording.frames.at(-1)!;
      camera = 0;
      navigate(replayOrigin);
      if (replayOrigin === "attempt") showResultLine(false);
      break;
    case "camera":
      camera = (camera + 1) % 3;
      render();
      draw();
      break;
    case "replayPlay":
      if (replayTick >= (recording.frames.at(-1)?.tick ?? 0)) replayTick = 0;
      replayPlaying = !replayPlaying;
      lastTime = performance.now();
      render();
      break;
    case "picture":
      picture();
      break;
    case "ranking":
      rankPanel(mode === "hard" ? "hard" : "normal", true);
      break;
    case "home":
      run = undefined;
      simulation = null;
      recording = new Recording();
      camera = 0;
      shown = preview();
      navigate("home");
      if (history.state?.elevatorGame) history.back();
      break;
  }
});
document.addEventListener("focusout", (e) => {
  const field = e.target;
  if (field instanceof HTMLInputElement && field.id === "force") {
    const kg = readKg(field.value);
    if (Number.isFinite(kg)) field.value = displayKg(kg);
    updateEffective();
  }
});
document.addEventListener("compositionend", (e) => {
  const field = e.target;
  if (field instanceof HTMLInputElement &&
      (field.id === "name" || field.id === "homeName")) saveName(field);
});
document.addEventListener("input", (e) => {
  const el = e.target as HTMLInputElement;
  if (el.matches("input:not([type=checkbox]),select")) {
    audio.unlock();
    audio.play("adjust");
  }
  switch (el.id) {
    case "name":
    case "homeName":
      saveName(el, (e as InputEvent).isComposing);
      break;
    case "forceRange":
      get("forceError")!.textContent = "";
      input("force").value = displayKg(sliderKg(el.valueAsNumber));
      updateEffective();
      break;
    case "force": {
      // Keep the caret beside the edited digit when grouping changes.
      if (/^[0-9,]+$/.test(el.value)) {
        const digits = el.value.replaceAll(",", "");
        if (digits && digits.length <= 5) {
          const left = el.value.slice(0, el.selectionStart ?? el.value.length).replaceAll(",", "").length;
          el.value = displayKg(Number(digits));
          let pos = 0, seen = 0;
          while (pos < el.value.length && seen < left) if (el.value[pos++] !== ",") seen++;
          el.setSelectionRange(pos, pos);
        }
      }
      get("forceError")!.textContent = "";
      input("forceRange").value = String(sliderPosition(readKg(el.value) || 0));
      updateEffective();
      break;
    }
    case "seek":
      replayPlaying = false;
      replayTick = el.valueAsNumber;
      shown = recording.at(replayTick);
      if (get("replayPlay")) get("replayPlay")!.textContent = t("play");
      draw();
      break;
    case "volume":
      settings.volume = el.valueAsNumber / 100;
      save();
      break;
  }
});
document.addEventListener("change", (e) => {
  const el = e.target as HTMLInputElement;
  if (el.id !== "sound" && el.matches("select,[type=checkbox]")) {
    audio.unlock();
    audio.play("select");
  }
  switch (el.id) {
    case "tutorial":
      setTutorial(el.checked, true);
      break;
    case "sound":
      settings.sound = el.checked;
      save();
      if (settings.sound) {
        audio.unlock();
        audio.play("click");
      } else audio.stop();
      break;
    case "quality":
      settings.quality = el.value === "low" ? "low" : "standard";
      save();
      draw();
      break;
    case "speed":
      replaySpeed = Number(el.value);
      break;
  }
});
ui.addEventListener("pointerdown", (e) => {
  const action = (e.target as HTMLElement).closest("button")?.id;
  if (
    (action !== "jump" && action !== "skip") ||
    !e.isPrimary ||
    e.button !== 0 ||
    activePointer !== null
  )
    return;
  // One press owns one action even when the jump button is replaced under the finger.
  e.preventDefault();
  activePointer = e.pointerId;
  const perform = action === "jump" ? jump : skipToResult;
  if (e.pointerType === "touch") touchControls.queue(perform);
  else perform();
});
for (const event of ["pointercancel", "pointerup"])
  document.addEventListener(event, (e) => {
    if ((e as PointerEvent).pointerId === activePointer) activePointer = null;
  });
document.addEventListener("keydown", (e) => {
  if (
    lesson &&
    !e.isComposing &&
    !e.repeat &&
    ["Enter", "Escape"].includes(e.key)
  ) {
    e.preventDefault();
    finishLesson(
      e.key === "Escape" || (e.target as HTMLElement).id === "lessonSkip",
    );
    return;
  }
  if (
    e.isComposing ||
    e.repeat ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    (e.target as Element).closest("dialog") ||
    modal.open ||
    paused
  )
    return;
  const target = e.target as HTMLElement;
  if (e.key === "Escape" && screen !== "home" && screen !== "summary") {
    e.preventDefault();
    pauseGame();
    return;
  }
  const jumpOnKeyDown = screen === "live" && target.id === "jump" && e.code === "Space";
  if (!jumpOnKeyDown && (e.key === "Enter" || e.code === "Space") &&
      target.closest("button,a[href],summary")) return;
  const seekShortcut = screen === "replay" && target.id === "seek" &&
    (e.code === "Space" || e.key === "ArrowLeft" || e.key === "ArrowRight");
  const field = target.closest("input,textarea,select,[contenteditable=true]");
  if (
    field && !seekShortcut &&
    !(screen === "prepare" && target.id === "force" && e.key === "Enter")
  )
    return;
  if (screen === "live" && e.code === "Space") jump();
  else if (screen === "replay" && e.code === "Space") {
    get("replayPlay")?.click();
    if (seekShortcut) get("seek")?.focus({ preventScroll: true });
  }
  else if (screen === "replay" && ["ArrowLeft", "ArrowRight"].includes(e.key)) {
    replayTick = Math.max(
      0,
      Math.min(
        recording.frames.at(-1)!.tick,
        replayTick + (e.key === "ArrowLeft" ? -HZ : HZ),
      ),
    );
    shown = recording.at(replayTick);
    input("seek").value = String(replayTick);
    draw();
  } else if (e.key === "Enter" && screen === "prepare") drop();
  else if (e.key === "Enter" && ["summary", "attempt"].includes(screen))
    get(screen === "summary" ? "again" : "advance")?.click();
  else if (
    e.key.toLowerCase() === "r" &&
    ["summary", "attempt"].includes(screen) &&
    recording.frames.length
  ) {
    get("watch")?.click();
  } else return;
  e.preventDefault();
});
document.addEventListener("visibilitychange", () => {
  activePointer = null;
  if (document.hidden) {
    resultSpeech.stop();
    audio.stop();
    if (screen === "live" || screen === "replay") pauseGame();
  } else lastTime = performance.now();
});
window.addEventListener("popstate", () => {
  if (!run || screen === "home") return;
  document.querySelector<HTMLDialogElement>(".condition-picker[open]")?.close();
  if (screen === "summary") {
    get("home")?.click();
    return;
  }
  if (!history.state?.elevatorGame)
    history.pushState({ elevatorGame: true }, "");
  pauseGame();
});
window.addEventListener("pagehide", () => {
  resultSpeech.stop();
  activePointer = null;
  audio.stop();
  if (!history.state?.elevatorShare) pauseGame();
});
window.addEventListener("orientationchange", () => {
  if (screen === "live") pauseGame();
});
window.addEventListener("online", () => void retryPending().catch(() => {}));
new ResizeObserver(() => {
  requestAnimationFrame(() => {
    draw();
    arrangeLesson?.();
  });
}).observe(stageElement);
canvas.addEventListener("webglcontextlost", (e) => {
  e.preventDefault();
  if (busy) return;
  loadError = true;
  scene?.dispose();
  scene = null;
  audio.stop();
  const activeRun = practice ?? run;
  if (activeRun?.active) {
    lesson = null;
    applyOutcome(activeRun, activeRun.active.key, {
      kind: "technical_abort",
      reason: "renderer_lost",
    });
    simulation?.dispose();
    simulation = null;
    paused = false;
    if (activeRun.endReason) summary();
    else prepare();
  }
  render();
  dialog(t("renderError"), btn("recover", "reload", "primary"));
});
modal.addEventListener("click", (e) => {
  if ((e.target as HTMLElement).id === "recover") {
    close();
    void load();
  }
});
async function load() {
  if (busy) return;
  busy = true;
  loadError = false;
  render();
  try {
    const { createScene } = await import("./render/scene");
    scene = await createScene(canvas);
    draw();
  } catch (error) {
    console.error("Elevator scene", error);
    loadError = true;
  } finally {
    busy = false;
    if (pendingStart && scene) start();
    else {
      pendingStart = false;
      if (loadError || screen !== "home") {
        render();
        if (scene) draw();
      }
    }
    if (loadError && screen !== "home")
      dialog(t("renderError"), btn("recover", "reload", "primary"));
  }
}
function restoreSharedResult() {
  let saved = history.state?.elevatorShare;
  if (saved?.tabKey) {
    try {
      saved = JSON.parse(sessionStorage.getItem(saved.tabKey) ?? "null");
    } catch { return; }
  }
  if (saved?.version !== 1 || !["attempt", "summary"].includes(saved.screen)) return;
  const restored: Run = saved.run;
  const rehearsal: Run | undefined = saved.practice;
  const row = (rehearsal ?? restored).history.at(-1);
  let power = saved.power;
  if (power && !Array.isArray(power.blankStarts)) {
    // Older shared results stored a single blackout. Keep their recorded lighting.
    const plan = row && planCabinPower(restored.seed, row.trial.stage, restored.mode);
    power = { ...power, blankStarts: plan?.blankStarts ?? [] };
  }
  recording = restoreRecording(row, saved.motionTick, power, saved.fallCues ?? saved.fallLine);
  run = restored;
  practice = rehearsal;
  lastFinished = !practice && row ? recording : undefined;
  experiment = { ...restored.experiment };
  mode = restored.mode;
  resultLine = saved.resultLine;
  resultGroup = saved.resultGroup;
  best = saved.best;
  newBest = saved.newBest;
  receipt = saved.receipt;
  // Older summaries were saved before display and must only be read on return.
  finishedRunId = saved.screen === "summary" ? restored.id : saved.finishedRunId;
  shown = recording.frames.at(-1) ?? preview(currentStage(), restored.entry);
  navigate(saved.screen);
  if (saved.screen === "attempt") showResultLine(false);
}
restoreSharedResult();
void load();
void retryPending().catch(() => {});
requestAnimationFrame(tick);
