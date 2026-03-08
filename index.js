#!/usr/bin/env node

const { render, SHAPES, POINT_CLOUD_SHAPES } = require("./renderer");
const { start } = require("./menu");

// If CLI args provided, run in legacy non-interactive mode
const shape = process.argv[2];

if (shape) {
  if (shape === "list") {
    console.log("Mesh shapes:    cube, sphere, torus, pyramid");
    console.log("Point clouds:   cloud, galaxy, helix, wave");
    console.log("Modes:          surface, wireframe, points");
    console.log("Usage: node index.js <shape> [mode]");
    console.log("\nRun without arguments for interactive mode.");
    process.exit(0);
  }

  if (!SHAPES[shape]) {
    console.log(`Unknown shape "${shape}". Available: ${Object.keys(SHAPES).join(", ")}`);
    process.exit(1);
  }

  const WIDTH = 80;
  const HEIGHT = 40;
  let mode = process.argv[3];
  if (!mode) {
    mode = POINT_CLOUD_SHAPES.has(shape) ? "points" : "surface";
  }

  const mesh = SHAPES[shape]();
  let angleX = 0, angleY = 0, angleZ = 0;

  process.stdout.write("\x1b[?25l");
  process.on("SIGINT", () => {
    process.stdout.write("\x1b[?25h\n");
    process.exit();
  });

  setInterval(() => {
    const frame = render(mesh, mode, angleX, angleY, angleZ, WIDTH, HEIGHT);
    process.stdout.write("\x1b[H" + frame);
    angleX += 0.03;
    angleY += 0.02;
    angleZ += 0.01;
  }, 50);
} else {
  // Interactive menu mode
  start();
}
