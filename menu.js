// menu.js — Interactive CLI menu system (zero dependencies)

const { render, SHAPES, POINT_CLOUD_SHAPES } = require("./renderer");

// ── ANSI helpers ──

const ESC = "\x1b[";
const CLEAR = ESC + "2J" + ESC + "H";
const HIDE_CURSOR = "\x1b[?25l";
const SHOW_CURSOR = "\x1b[?25h";
const RESET = ESC + "0m";
const BOLD = ESC + "1m";
const DIM = ESC + "2m";
const INVERT = ESC + "7m";

const FG = {
  white:   ESC + "97m",
  cyan:    ESC + "96m",
  green:   ESC + "92m",
  magenta: ESC + "95m",
  yellow:  ESC + "93m",
  red:     ESC + "91m",
  blue:    ESC + "94m",
};

const COLOR_NAMES = Object.keys(FG);

// ── Wordmark ──

const WORDMARK = [
  "╔╦╗╔═╗╦═╗╔╦╗╦╔╗╔╔═╗╦    ╔═╗╔╦╗",
  " ║ ║╣ ╠╦╝║║║║║║║╠═╣║    ╠═╝ ║║",
  " ╩ ╚═╝╩╚═╩ ╩╩╝╚╝╩ ╩╩═╝  ╩ ═╩╝",
];

// ── Shape list for menu ──

const MESH_SHAPES = ["cube", "sphere", "torus", "pyramid"];
const CLOUD_SHAPES = ["cloud", "galaxy", "helix", "wave"];
const ALL_SHAPES = [...MESH_SHAPES, ...CLOUD_SHAPES];
const MODES = ["surface", "wireframe", "points"];

// ── State ──

let state = "splash";
let selectedShape = 0;
let selectedMode = 0;
let modelColorIdx = 0;  // index into COLOR_NAMES
let lightColorIdx = 1;  // start on cyan
let colorSubStep = 0;   // 0 = model color, 1 = light color

// Viewer state
let angleX = 0, angleY = 0, angleZ = 0;
let renderInterval = null;
let currentMesh = null;

// Splash animation
let splashAngle = 0;
let splashInterval = null;

// ── Screen dimensions ──

function getSize() {
  return {
    w: process.stdout.columns || 80,
    h: process.stdout.rows || 24,
  };
}

// ── Drawing helpers ──

function moveTo(x, y) {
  return ESC + (y + 1) + ";" + (x + 1) + "H";
}

function centerText(text, width) {
  const pad = Math.max(0, Math.floor((width - stripAnsi(text).length) / 2));
  return " ".repeat(pad) + text;
}

function stripAnsi(str) {
  return str.replace(/\x1b\[[0-9;]*m/g, "");
}

// ── Colorize a rendered frame ──

function colorizeFrame(frame, fgCode, lightCode) {
  let out = "";
  for (let i = 0; i < frame.length; i++) {
    const ch = frame[i];
    if (ch === " " || ch === "\n") {
      out += ch;
    } else {
      // Blend: use light color for bright chars, model color for dim
      const isBright = "#@%*0O+".includes(ch);
      const code = isBright ? lightCode : fgCode;
      out += code + ch + RESET;
    }
  }
  return out;
}

// ── Screens ──

function drawSplash() {
  const { w, h } = getSize();
  let out = CLEAR;

  const startY = Math.max(0, Math.floor(h / 2) - 8);

  // Wordmark
  for (let i = 0; i < WORDMARK.length; i++) {
    out += moveTo(0, startY + i) + centerText(FG.cyan + BOLD + WORDMARK[i] + RESET, w);
  }

  // Subtitle
  out += moveTo(0, startY + 4) + centerText(DIM + "Interactive ASCII 3D Shape Viewer" + RESET, w);

  // Mini spinning cube preview
  const miniW = 30, miniH = 12;
  const miniMesh = SHAPES.cube();
  const miniFrame = render(miniMesh, "wireframe", splashAngle, splashAngle * 0.7, 0, miniW, miniH);
  const lines = miniFrame.split("\n");
  const previewStartY = startY + 6;
  for (let i = 0; i < lines.length && i < miniH; i++) {
    const colored = colorizeFrame(lines[i], FG.magenta, FG.cyan);
    out += moveTo(0, previewStartY + i) + centerText(colored, w);
  }

  // Prompt
  out += moveTo(0, previewStartY + miniH + 1) + centerText(BOLD + "Press ENTER to start" + RESET, w);
  out += moveTo(0, h - 1) + centerText(DIM + "terminal-3d v1.0" + RESET, w);

  process.stdout.write(out);
}

function drawModelSelect() {
  const { w, h } = getSize();
  let out = CLEAR;

  const startY = 2;
  out += moveTo(0, startY) + centerText(BOLD + FG.cyan + "SELECT MODEL" + RESET, w);

  // Meshes group
  out += moveTo(0, startY + 2) + centerText(DIM + "── Meshes ──" + RESET, w);
  for (let i = 0; i < MESH_SHAPES.length; i++) {
    const name = MESH_SHAPES[i];
    const idx = i;
    const label = idx === selectedShape
      ? INVERT + BOLD + " > " + name.toUpperCase() + " " + RESET
      : "   " + name;
    out += moveTo(0, startY + 3 + i) + centerText(label, w);
  }

  // Point clouds group
  out += moveTo(0, startY + 3 + MESH_SHAPES.length + 1) + centerText(DIM + "── Point Clouds ──" + RESET, w);
  for (let i = 0; i < CLOUD_SHAPES.length; i++) {
    const name = CLOUD_SHAPES[i];
    const idx = MESH_SHAPES.length + i;
    const label = idx === selectedShape
      ? INVERT + BOLD + " > " + name.toUpperCase() + " " + RESET
      : "   " + name;
    out += moveTo(0, startY + 4 + MESH_SHAPES.length + 1 + i) + centerText(label, w);
  }

  // Footer
  out += moveTo(0, h - 2) + centerText(DIM + "↑↓ Navigate   ENTER Select   ESC Quit" + RESET, w);

  process.stdout.write(out);
}

function drawModeSelect() {
  const { w, h } = getSize();
  let out = CLEAR;

  const shapeName = ALL_SHAPES[selectedShape];
  const startY = Math.floor(h / 2) - 4;

  out += moveTo(0, startY) + centerText(BOLD + FG.cyan + "RENDER MODE" + RESET + DIM + "  (" + shapeName + ")" + RESET, w);

  for (let i = 0; i < MODES.length; i++) {
    const label = i === selectedMode
      ? INVERT + BOLD + " > " + MODES[i].toUpperCase() + " " + RESET
      : "   " + MODES[i];
    out += moveTo(0, startY + 2 + i) + centerText(label, w);
  }

  out += moveTo(0, h - 2) + centerText(DIM + "↑↓ Navigate   ENTER Select   ESC Back" + RESET, w);

  process.stdout.write(out);
}

function drawColorSelect() {
  const { w, h } = getSize();
  let out = CLEAR;

  const startY = 2;
  const title = colorSubStep === 0 ? "MODEL COLOR" : "LIGHT COLOR";
  const subtitle = colorSubStep === 0 ? "Color of the shape" : "Color of bright highlights";
  const currentIdx = colorSubStep === 0 ? modelColorIdx : lightColorIdx;

  out += moveTo(0, startY) + centerText(BOLD + FG.cyan + title + RESET, w);
  out += moveTo(0, startY + 1) + centerText(DIM + subtitle + RESET, w);

  for (let i = 0; i < COLOR_NAMES.length; i++) {
    const name = COLOR_NAMES[i];
    const swatch = FG[name] + "████" + RESET;
    const label = i === currentIdx
      ? INVERT + BOLD + " > " + RESET + " " + swatch + " " + FG[name] + BOLD + name + RESET
      : "   " + " " + swatch + " " + name;
    out += moveTo(0, startY + 3 + i) + centerText(label, w);
  }

  // Preview swatch
  const previewY = startY + 3 + COLOR_NAMES.length + 1;
  const mCol = FG[COLOR_NAMES[modelColorIdx]];
  const lCol = FG[COLOR_NAMES[lightColorIdx]];
  out += moveTo(0, previewY) + centerText(
    DIM + "Model: " + RESET + mCol + "████" + RESET +
    DIM + "  Light: " + RESET + lCol + "████" + RESET, w
  );

  const step = colorSubStep === 0 ? "1/2" : "2/2";
  out += moveTo(0, h - 2) + centerText(DIM + "↑↓ Navigate   ENTER Select   ESC Back  [" + step + "]" + RESET, w);

  process.stdout.write(out);
}

function startViewer() {
  const shapeName = ALL_SHAPES[selectedShape];
  currentMesh = SHAPES[shapeName]();

  // Auto-select mode if the user picked something nonsensical
  const mode = MODES[selectedMode];

  angleX = 0;
  angleY = 0;
  angleZ = 0;

  renderInterval = setInterval(() => {
    drawViewer();
    angleX += 0.03;
    angleY += 0.02;
    angleZ += 0.01;
  }, 50);
}

function stopViewer() {
  if (renderInterval) {
    clearInterval(renderInterval);
    renderInterval = null;
  }
}

function drawViewer() {
  const { w, h } = getSize();

  // Reserve 1 line for status bar
  const renderH = h - 1;
  const mode = MODES[selectedMode];

  const frame = render(currentMesh, mode, angleX, angleY, angleZ, w, renderH);
  const fgCode = FG[COLOR_NAMES[modelColorIdx]];
  const lgCode = FG[COLOR_NAMES[lightColorIdx]];
  const colored = colorizeFrame(frame, fgCode, lgCode);

  // Status bar
  const shapeName = ALL_SHAPES[selectedShape];
  const mColor = COLOR_NAMES[modelColorIdx];
  const lColor = COLOR_NAMES[lightColorIdx];
  const bar = DIM + ` ${shapeName}  ${mode}  model:${mColor}  light:${lColor}` + RESET
    + "  " + BOLD + "[Q]" + RESET + DIM + " Menu  " + RESET
    + BOLD + "[M]" + RESET + DIM + " Mode  " + RESET
    + BOLD + "[C]" + RESET + DIM + " Color  " + RESET
    + BOLD + "[L]" + RESET + DIM + " Light" + RESET;

  process.stdout.write(ESC + "H" + colored + moveTo(0, h - 1) + bar + ESC + "K");
}

// ── Splash animation ──

function startSplash() {
  state = "splash";
  splashAngle = 0;
  drawSplash();
  splashInterval = setInterval(() => {
    splashAngle += 0.05;
    drawSplash();
  }, 80);
}

function stopSplash() {
  if (splashInterval) {
    clearInterval(splashInterval);
    splashInterval = null;
  }
}

// ── State transitions ──

function goTo(newState) {
  stopSplash();
  stopViewer();

  state = newState;

  switch (state) {
    case "splash":
      startSplash();
      break;
    case "modelSelect":
      drawModelSelect();
      break;
    case "modeSelect":
      drawModeSelect();
      break;
    case "colorSelect":
      colorSubStep = 0;
      drawColorSelect();
      break;
    case "viewer":
      startViewer();
      break;
  }
}

// ── Input handling ──

function handleKey(key) {
  // Ctrl+C always exits
  if (key === "\x03") {
    cleanup();
    process.exit();
  }

  switch (state) {
    case "splash":
      handleSplashKey(key);
      break;
    case "modelSelect":
      handleModelSelectKey(key);
      break;
    case "modeSelect":
      handleModeSelectKey(key);
      break;
    case "colorSelect":
      handleColorSelectKey(key);
      break;
    case "viewer":
      handleViewerKey(key);
      break;
  }
}

function handleSplashKey(key) {
  if (key === "\r" || key === "\n") {
    goTo("modelSelect");
  } else if (key === "\x1b" || key === "q") {
    cleanup();
    process.exit();
  }
}

function handleModelSelectKey(key) {
  if (key === "\x1b[A") { // up
    selectedShape = (selectedShape - 1 + ALL_SHAPES.length) % ALL_SHAPES.length;
    drawModelSelect();
  } else if (key === "\x1b[B") { // down
    selectedShape = (selectedShape + 1) % ALL_SHAPES.length;
    drawModelSelect();
  } else if (key === "\r" || key === "\n") {
    // Auto-set default mode for shape type
    const shapeName = ALL_SHAPES[selectedShape];
    if (POINT_CLOUD_SHAPES.has(shapeName)) {
      selectedMode = 2; // points
    } else {
      selectedMode = 0; // surface
    }
    goTo("modeSelect");
  } else if (key === "\x1b" || key === "q") {
    goTo("splash");
  }
}

function handleModeSelectKey(key) {
  if (key === "\x1b[A") {
    selectedMode = (selectedMode - 1 + MODES.length) % MODES.length;
    drawModeSelect();
  } else if (key === "\x1b[B") {
    selectedMode = (selectedMode + 1) % MODES.length;
    drawModeSelect();
  } else if (key === "\r" || key === "\n") {
    goTo("colorSelect");
  } else if (key === "\x1b") {
    goTo("modelSelect");
  }
}

function handleColorSelectKey(key) {
  const currentIdx = colorSubStep === 0 ? modelColorIdx : lightColorIdx;

  if (key === "\x1b[A") {
    const newIdx = (currentIdx - 1 + COLOR_NAMES.length) % COLOR_NAMES.length;
    if (colorSubStep === 0) modelColorIdx = newIdx; else lightColorIdx = newIdx;
    drawColorSelect();
  } else if (key === "\x1b[B") {
    const newIdx = (currentIdx + 1) % COLOR_NAMES.length;
    if (colorSubStep === 0) modelColorIdx = newIdx; else lightColorIdx = newIdx;
    drawColorSelect();
  } else if (key === "\r" || key === "\n") {
    if (colorSubStep === 0) {
      colorSubStep = 1;
      drawColorSelect();
    } else {
      goTo("viewer");
    }
  } else if (key === "\x1b") {
    if (colorSubStep === 1) {
      colorSubStep = 0;
      drawColorSelect();
    } else {
      goTo("modeSelect");
    }
  }
}

function handleViewerKey(key) {
  if (key === "q" || key === "\x1b") {
    goTo("modelSelect");
  } else if (key === "m" || key === "M") {
    selectedMode = (selectedMode + 1) % MODES.length;
  } else if (key === "c" || key === "C") {
    modelColorIdx = (modelColorIdx + 1) % COLOR_NAMES.length;
  } else if (key === "l" || key === "L") {
    lightColorIdx = (lightColorIdx + 1) % COLOR_NAMES.length;
  }
}

// ── Cleanup ──

function cleanup() {
  stopSplash();
  stopViewer();
  process.stdout.write(SHOW_CURSOR + RESET + CLEAR);
}

// ── Main ──

function start() {
  process.stdout.write(HIDE_CURSOR);

  // Raw mode for keypresses
  if (process.stdin.isTTY) {
    process.stdin.setRawMode(true);
  }
  process.stdin.resume();
  process.stdin.setEncoding("utf8");

  process.stdin.on("data", (data) => {
    handleKey(data);
  });

  process.on("SIGINT", () => {
    cleanup();
    process.exit();
  });

  process.on("exit", () => {
    process.stdout.write(SHOW_CURSOR + RESET);
  });

  // Start at splash
  goTo("splash");
}

module.exports = { start };
