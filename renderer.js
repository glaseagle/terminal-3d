// renderer.js — Pure rendering functions and shape generators

const ASPECT_RATIO = 0.5; // terminal chars are ~2x tall
const FOV = 1.5;
const LIGHT = normalize([0.6, -0.8, -0.5]);

const SHADE_CHARS_SURFACE = " .:-=+*#%@";
const SHADE_CHARS_WIRE = " .";
const SHADE_CHARS_POINT = " .,*+o0O#@";

const SHAPES = {
  cube: generateCube,
  sphere: generateSphere,
  torus: generateTorus,
  pyramid: generatePyramid,
  cloud: generateRandomCloud,
  galaxy: generateGalaxy,
  helix: generateHelix,
  wave: generateWave,
};

const POINT_CLOUD_SHAPES = new Set(["cloud", "galaxy", "helix", "wave"]);

function render(mesh, mode, angleX, angleY, angleZ, width, height) {
  const aspect = width / height * ASPECT_RATIO;
  const depthBuf = new Float64Array(width * height).fill(Infinity);
  const charBuf = new Array(width * height).fill(" ");

  const projected = mesh.vertices.map((v) => {
    const r = rotateXYZ(v, angleX, angleY, angleZ);
    return { world: r, screen: project(r, width, height, aspect) };
  });

  if (mode === "wireframe") {
    renderWireframe(mesh, projected, depthBuf, charBuf, width, height);
  } else if (mode === "points") {
    renderPoints(mesh, projected, depthBuf, charBuf, width, height);
  } else {
    renderSurface(mesh, projected, depthBuf, charBuf, width, height);
  }

  let out = "";
  for (let y = 0; y < height; y++) {
    let row = "";
    for (let x = 0; x < width; x++) {
      row += charBuf[y * width + x];
    }
    out += row + "\n";
  }
  return out;
}

function renderSurface(mesh, projected, depthBuf, charBuf, width, height) {
  for (const face of mesh.faces) {
    const verts = face.map((i) => projected[i]);
    const a = verts[0].world;
    const b = verts[1].world;
    const c = verts[2].world;

    const normal = normalize(cross(sub(b, a), sub(c, a)));
    let lum = -dot(normal, LIGHT);
    if (lum < 0) lum = 0;

    const charIdx = Math.floor(lum * (SHADE_CHARS_SURFACE.length - 1));
    const ch = SHADE_CHARS_SURFACE[charIdx];

    rasterTriangle(
      verts[0].screen, verts[1].screen, verts[2].screen,
      (verts[0].world[2] + verts[1].world[2] + verts[2].world[2]) / 3,
      ch, depthBuf, charBuf, width, height
    );
  }
}

function renderWireframe(mesh, projected, depthBuf, charBuf, width, height) {
  const edges = new Set();
  for (const face of mesh.faces) {
    for (let i = 0; i < face.length; i++) {
      const a = face[i];
      const b = face[(i + 1) % face.length];
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      edges.add(key);
    }
  }

  for (const key of edges) {
    const [ai, bi] = key.split("-").map(Number);
    const a = projected[ai];
    const b = projected[bi];
    drawLine(a.screen, b.screen, (a.world[2] + b.world[2]) / 2, depthBuf, charBuf, width, height);
  }
}

function renderPoints(mesh, projected, depthBuf, charBuf, width, height) {
  for (const p of projected) {
    const [sx, sy] = p.screen;
    if (sx >= 0 && sx < width && sy >= 0 && sy < height) {
      const idx = sy * width + sx;
      const z = p.world[2];
      if (z < depthBuf[idx]) {
        depthBuf[idx] = z;
        const depthNorm = 1 - (z + 2) / 4;
        const clamped = Math.max(0, Math.min(1, depthNorm));
        const ci = Math.floor(clamped * (SHADE_CHARS_POINT.length - 1));
        charBuf[idx] = SHADE_CHARS_POINT[ci];
      }
    }
  }
}

function drawLine(p0, p1, z, depthBuf, charBuf, width, height) {
  const dx = p1[0] - p0[0];
  const dy = p1[1] - p0[1];
  const steps = Math.max(Math.abs(dx), Math.abs(dy), 1);

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = Math.round(p0[0] + dx * t);
    const y = Math.round(p0[1] + dy * t);
    if (x >= 0 && x < width && y >= 0 && y < height) {
      const idx = y * width + x;
      if (z < depthBuf[idx]) {
        depthBuf[idx] = z;
        charBuf[idx] = "#";
      }
    }
  }
}

function rasterTriangle(p0, p1, p2, z, ch, depthBuf, charBuf, width, height) {
  let minY = Math.max(0, Math.min(p0[1], p1[1], p2[1]));
  let maxY = Math.min(height - 1, Math.max(p0[1], p1[1], p2[1]));

  for (let y = minY; y <= maxY; y++) {
    let minX = width, maxX = 0;
    scanEdge(p0, p1, y, (x) => { minX = Math.min(minX, x); maxX = Math.max(maxX, x); });
    scanEdge(p1, p2, y, (x) => { minX = Math.min(minX, x); maxX = Math.max(maxX, x); });
    scanEdge(p2, p0, y, (x) => { minX = Math.min(minX, x); maxX = Math.max(maxX, x); });

    minX = Math.max(0, minX);
    maxX = Math.min(width - 1, maxX);
    for (let x = minX; x <= maxX; x++) {
      const idx = y * width + x;
      if (z < depthBuf[idx]) {
        depthBuf[idx] = z;
        charBuf[idx] = ch;
      }
    }
  }
}

function scanEdge(a, b, y, cb) {
  if ((a[1] > y && b[1] > y) || (a[1] < y && b[1] < y)) return;
  if (a[1] === b[1]) { cb(a[0]); cb(b[0]); return; }
  const t = (y - a[1]) / (b[1] - a[1]);
  if (t >= 0 && t <= 1) cb(Math.round(a[0] + t * (b[0] - a[0])));
}

function project(v, width, height, aspect) {
  const z = v[2] + 5;
  const scale = FOV / z;
  const sx = Math.round(width / 2 + v[0] * scale * width / aspect);
  const sy = Math.round(height / 2 - v[1] * scale * height);
  return [sx, sy];
}

// --- Math helpers ---

function rotateXYZ(v, ax, ay, az) {
  let [x, y, z] = v;
  let c = Math.cos(ax), s = Math.sin(ax);
  let y1 = y * c - z * s, z1 = y * s + z * c;
  y = y1; z = z1;
  c = Math.cos(ay); s = Math.sin(ay);
  let x1 = x * c + z * s; z1 = -x * s + z * c;
  x = x1; z = z1;
  c = Math.cos(az); s = Math.sin(az);
  x1 = x * c - y * s; y1 = x * s + y * c;
  return [x1, y1, z];
}

function cross(a, b) {
  return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
}

function dot(a, b) { return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]; }
function sub(a, b) { return [a[0]-b[0], a[1]-b[1], a[2]-b[2]]; }

function normalize(v) {
  const len = Math.sqrt(v[0]*v[0]+v[1]*v[1]+v[2]*v[2]) || 1;
  return [v[0]/len, v[1]/len, v[2]/len];
}

// --- Shape generators ---

function generateCube() {
  const s = 1;
  const vertices = [
    [-s,-s,-s],[s,-s,-s],[s,s,-s],[-s,s,-s],
    [-s,-s,s],[s,-s,s],[s,s,s],[-s,s,s],
  ];
  const faces = [
    [0,1,2],[0,2,3],[4,6,5],[4,7,6],
    [0,4,5],[0,5,1],[2,6,7],[2,7,3],
    [0,3,7],[0,7,4],[1,5,6],[1,6,2],
  ];
  return { vertices, faces };
}

function generateSphere() {
  const rows = 16, cols = 24;
  const vertices = [];
  const faces = [];
  for (let i = 0; i <= rows; i++) {
    const phi = (Math.PI * i) / rows;
    for (let j = 0; j <= cols; j++) {
      const theta = (2 * Math.PI * j) / cols;
      vertices.push([
        Math.sin(phi) * Math.cos(theta),
        Math.cos(phi),
        Math.sin(phi) * Math.sin(theta),
      ]);
    }
  }
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const a = i * (cols + 1) + j;
      const b = a + cols + 1;
      faces.push([a, b, a + 1]);
      faces.push([a + 1, b, b + 1]);
    }
  }
  return { vertices, faces };
}

function generateTorus() {
  const R = 1, r = 0.4;
  const rows = 24, cols = 32;
  const vertices = [];
  const faces = [];
  for (let i = 0; i <= rows; i++) {
    const phi = (2 * Math.PI * i) / rows;
    for (let j = 0; j <= cols; j++) {
      const theta = (2 * Math.PI * j) / cols;
      vertices.push([
        (R + r * Math.cos(theta)) * Math.cos(phi),
        r * Math.sin(theta),
        (R + r * Math.cos(theta)) * Math.sin(phi),
      ]);
    }
  }
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const a = i * (cols + 1) + j;
      const b = a + cols + 1;
      faces.push([a, b, a + 1]);
      faces.push([a + 1, b, b + 1]);
    }
  }
  return { vertices, faces };
}

function generatePyramid() {
  const vertices = [
    [0, 1.2, 0], [-1, -0.5, -1], [1, -0.5, -1],
    [1, -0.5, 1], [-1, -0.5, 1],
  ];
  const faces = [
    [0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 1],
    [1, 3, 2], [1, 4, 3],
  ];
  return { vertices, faces };
}

function generateRandomCloud() {
  const vertices = [];
  const N = 2000;
  for (let i = 0; i < N; i++) {
    const r = 1.3;
    const x = (Math.random() - 0.5) * 2 * r + (Math.random() - 0.5) * r;
    const y = (Math.random() - 0.5) * 2 * r + (Math.random() - 0.5) * r;
    const z = (Math.random() - 0.5) * 2 * r + (Math.random() - 0.5) * r;
    vertices.push([x, y, z]);
  }
  return { vertices, faces: [] };
}

function generateGalaxy() {
  const vertices = [];
  const arms = 3;
  const pointsPerArm = 600;
  const spread = 0.3;
  for (let a = 0; a < arms; a++) {
    const armOffset = (2 * Math.PI * a) / arms;
    for (let i = 0; i < pointsPerArm; i++) {
      const t = i / pointsPerArm;
      const dist = t * 1.5;
      const angle = armOffset + t * 3;
      const x = Math.cos(angle) * dist + (Math.random() - 0.5) * spread * (1 + t);
      const z = Math.sin(angle) * dist + (Math.random() - 0.5) * spread * (1 + t);
      const y = (Math.random() - 0.5) * 0.1 * (1 - t * 0.5);
      vertices.push([x, y, z]);
    }
  }
  for (let i = 0; i < 200; i++) {
    const r = Math.random() * 0.2;
    const a = Math.random() * Math.PI * 2;
    const y = (Math.random() - 0.5) * 0.08;
    vertices.push([Math.cos(a) * r, y, Math.sin(a) * r]);
  }
  return { vertices, faces: [] };
}

function generateHelix() {
  const vertices = [];
  const turns = 3;
  const N = 1500;
  const radius = 0.8;
  for (let i = 0; i < N; i++) {
    const t = i / N;
    const angle = t * turns * 2 * Math.PI;
    const y = (t - 0.5) * 2.5;
    for (const offset of [0, Math.PI]) {
      const x = Math.cos(angle + offset) * radius + (Math.random() - 0.5) * 0.1;
      const z = Math.sin(angle + offset) * radius + (Math.random() - 0.5) * 0.1;
      const yy = y + (Math.random() - 0.5) * 0.05;
      vertices.push([x, yy, z]);
    }
  }
  return { vertices, faces: [] };
}

function generateWave() {
  const vertices = [];
  const res = 50;
  for (let i = 0; i < res; i++) {
    for (let j = 0; j < res; j++) {
      const x = (i / res - 0.5) * 3;
      const z = (j / res - 0.5) * 3;
      const d = Math.sqrt(x * x + z * z);
      const y = Math.sin(d * 4) * 0.4 * Math.exp(-d * 0.5);
      vertices.push([x, y, z]);
    }
  }
  return { vertices, faces: [] };
}

module.exports = {
  render,
  SHAPES,
  POINT_CLOUD_SHAPES,
  generateCube,
  generateSphere,
  generateTorus,
  generatePyramid,
  generateRandomCloud,
  generateGalaxy,
  generateHelix,
  generateWave,
};
