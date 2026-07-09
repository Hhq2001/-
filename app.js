(function () {
  "use strict";

  const STORAGE_KEY = "voc-color-fingerprint-db-v1";
  const STRICT_STAGE_MAX_DISTANCE = 1.25;
  const STRICT_PAIR_MAX_DISTANCE = 1.15;
  const STRICT_TRANSITION_MAX_DISTANCE = 0.75;
  const MIXED_JOINT_MAX_DISTANCE = 0.46;
  const MIXED_JOINT_MIN_MARGIN = 0.08;
  const MIXED_JOINT_SINGLE_DOMINANCE = 0.65;
  const SINGLE_NEAR_TIE_FUMED_MAX = 0.1;
  const SINGLE_NEAR_TIE_AFTER_MAX = 0.55;
  const SINGLE_NEAR_TIE_PAIR_MAX = 0.3;
  const SINGLE_NEAR_TIE_TRANSITION_MAX = 0.18;
  const SINGLE_NEAR_TIE_MARGIN = 0.025;
  const rangeDatabase = window.VOC_RANGE_DATABASE || null;
  const mixedRangeDatabase = window.MIXED_COLOR_RANGE_DATABASE || null;
  const gasMetadata = {
    THF: { en: "Tetrahydrofuran", formula: "C4H8O", cas: "109-99-9", aliases: "THF", molarMass: "72.11 g/mol", density: "0.889 g/mL", boilingPoint: "66.0 °C", densityCondition: "20 °C", boilingCondition: "1 atm" },
    丙酮: { en: "Acetone", formula: "C3H6O", cas: "67-64-1", aliases: "DMK", molarMass: "58.08 g/mol", density: "0.791 g/mL", boilingPoint: "56.1 °C", densityCondition: "20 °C", boilingCondition: "1 atm" },
    乙腈: { en: "Acetonitrile", formula: "C2H3N", cas: "75-05-8", aliases: "MeCN, AcN", molarMass: "41.05 g/mol", density: "0.786 g/mL", boilingPoint: "81.6 °C", densityCondition: "20 °C", boilingCondition: "1 atm" },
    乙醚: { en: "Diethyl ether", formula: "C4H10O", cas: "60-29-7", aliases: "Ether", molarMass: "74.12 g/mol", density: "0.713 g/mL", boilingPoint: "34.6 °C", densityCondition: "20 °C", boilingCondition: "1 atm" },
    二氯甲烷: { en: "Dichloromethane", formula: "CH2Cl2", cas: "75-09-2", aliases: "DCM", molarMass: "84.93 g/mol", density: "1.326 g/mL", boilingPoint: "39.6 °C", densityCondition: "20 °C", boilingCondition: "1 atm" },
    氯仿: { en: "Chloroform / Trichloromethane", formula: "CHCl3", cas: "67-66-3", aliases: "TCM", molarMass: "119.38 g/mol", density: "1.489 g/mL", boilingPoint: "61.2 °C", densityCondition: "20 °C", boilingCondition: "1 atm" },
    甲苯: { en: "Toluene", formula: "C7H8", cas: "108-88-3", aliases: "Methylbenzene", molarMass: "92.14 g/mol", density: "0.867 g/mL", boilingPoint: "110.6 °C", densityCondition: "20 °C", boilingCondition: "1 atm" },
    甲醇: { en: "Methanol", formula: "CH4O", cas: "67-56-1", aliases: "MeOH", molarMass: "32.04 g/mol", density: "0.792 g/mL", boilingPoint: "64.7 °C", densityCondition: "20 °C", boilingCondition: "1 atm" }
  };
  const gasDisplayNames = {
    THF: "Tetrahydrofuran",
    丙酮: "Acetone",
    乙腈: "Acetonitrile",
    乙醚: "Diethyl ether",
    二氯: "Dichloromethane",
    二氯甲烷: "Dichloromethane",
    氯仿: "Chloroform",
    甲苯: "Toluene",
    甲醇: "Methanol"
  };

  const stages = {
    sampleFumed: makeStage("sampleFumed"),
    sampleAfter: makeStage("sampleAfter"),
    refFumed: { image: null, fingerprint: null },
    refAfter: { image: null, fingerprint: null }
  };
  let database = loadDatabase();

  const els = {
    dbStatus: document.getElementById("dbStatus"),
    resultText: document.getElementById("resultText"),
    rankList: document.getElementById("rankList"),
    gasDetails: document.getElementById("gasDetails"),
    featureTable: document.getElementById("featureTable"),
    libraryList: document.getElementById("libraryList"),
    gasNameInput: document.getElementById("gasNameInput"),
    refFumedState: document.getElementById("refFumedState"),
    refAfterState: document.getElementById("refAfterState")
  };

  bindImageInput("sampleFumedInput", "sampleFumed");
  bindImageInput("sampleAfterInput", "sampleAfter");
  bindReferenceInput("refFumedInput", "refFumed", "refFumedState");
  bindReferenceInput("refAfterInput", "refAfter", "refAfterState");

  document.querySelectorAll("[data-auto]").forEach((button) => {
    button.addEventListener("click", () => autoLocate(button.dataset.auto));
  });

  document.querySelectorAll("[data-clear]").forEach((button) => {
    button.addEventListener("click", () => {
      const stage = stages[button.dataset.clear];
      stage.spots = [];
      updateOverlay(button.dataset.clear);
      updateSampleFeatureView();
      setStateText(button.dataset.clear, "Points cleared. Click the three dot centers on the image.");
    });
  });

  document.querySelectorAll(".canvas-wrap").forEach((wrap) => {
    wrap.addEventListener("click", (event) => {
      const key = wrap.dataset.stage;
      const stage = stages[key];
      if (!stage || !stage.imageData) return;
      const rect = wrap.getBoundingClientRect();
      const x = ((event.clientX - rect.left) / rect.width) * stage.imageData.width;
      const y = ((event.clientY - rect.top) / rect.height) * stage.imageData.height;
      const radius = estimateRadiusNear(stage.imageData, x, y) || Math.max(8, Math.min(stage.imageData.width, stage.imageData.height) * 0.045);
      if (stage.spots.length >= 3) stage.spots.shift();
      stage.spots.push({ x, y, radius });
      stage.spots = sortSpots(stage.spots);
      updateOverlay(key);
      updateSampleFeatureView();
      setStateText(key, stage.spots.length === 3 ? "Manually located 3 dots" : `Located ${stage.spots.length}/3 dots`);
    });
  });

  document.getElementById("identifyBtn").addEventListener("click", identifySample);
  document.getElementById("saveRefBtn").addEventListener("click", saveReference);
  document.getElementById("saveSampleAsRefBtn").addEventListener("click", saveSampleAsReference);
  document.getElementById("exportBtn").addEventListener("click", exportDatabase);
  document.getElementById("importInput").addEventListener("change", importDatabase);
  document.getElementById("copySampleBtn").addEventListener("click", copySampleFingerprint);

  renderDatabase();

  function makeStage(prefix) {
    return {
      canvas: document.getElementById(`${prefix}Canvas`),
      overlay: document.getElementById(`${prefix}Overlay`),
      image: null,
      imageData: null,
      spots: []
    };
  }

  function bindImageInput(inputId, key) {
    document.getElementById(inputId).addEventListener("change", async (event) => {
      const file = event.target.files && event.target.files[0];
      if (!file) return;
      await loadIntoStage(file, key);
      autoLocate(key);
    });
  }

  function bindReferenceInput(inputId, key, stateId) {
    document.getElementById(inputId).addEventListener("change", async (event) => {
      const file = event.target.files && event.target.files[0];
      if (!file) return;
      const image = await loadImage(file);
      const prepared = drawToScratch(image);
      const spots = detectSpots(prepared.imageData);
      if (spots.length !== 3) {
        stages[key] = { image, fingerprint: null };
        document.getElementById(stateId).textContent = `${key === "refFumed" ? "Fumed" : "After air"}: failed to locate 3 dots`;
        return;
      }
      const fingerprint = extractStageFingerprint(prepared.imageData, spots);
      stages[key] = { image, fingerprint };
      document.getElementById(stateId).textContent = `${key === "refFumed" ? "Fumed" : "After air"}: extracted 3 dots`;
    });
  }

  async function loadIntoStage(file, key) {
    const image = await loadImage(file);
    const stage = stages[key];
    const canvas = stage.canvas;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const maxSide = 1200;
    const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    stage.image = image;
    stage.imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    stage.spots = [];
    updateOverlay(key);
    setStateText(key, "Image loaded");
  }

  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Failed to read image"));
      image.src = URL.createObjectURL(file);
    });
  }

  function drawToScratch(image) {
    const canvas = document.createElement("canvas");
    const maxSide = 1000;
    const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return { canvas, imageData: ctx.getImageData(0, 0, canvas.width, canvas.height) };
  }

  function autoLocate(key) {
    const stage = stages[key];
    if (!stage || !stage.imageData) {
      setStateText(key, "Choose an image first");
      return;
    }
    stage.spots = detectSpots(stage.imageData);
    updateOverlay(key);
    updateSampleFeatureView();
    setStateText(key, stage.spots.length === 3 ? "Auto-located 3 dots" : `Auto-located ${stage.spots.length}/3 dots; manual correction is available`);
  }

  function detectSpots(imageData) {
    const { width, height, data } = imageData;
    const sampleStep = Math.max(1, Math.floor(Math.sqrt((width * height) / 300000)));
    const bg = estimateBlackBackground(imageData, sampleStep);
    const maskWidth = Math.ceil(width / sampleStep);
    const maskHeight = Math.ceil(height / sampleStep);
    const mask = new Uint8Array(maskWidth * maskHeight);
    const bgLum = luminance(bg.r, bg.g, bg.b);

    for (let my = 0; my < maskHeight; my++) {
      for (let mx = 0; mx < maskWidth; mx++) {
        const x = Math.min(width - 1, mx * sampleStep);
        const y = Math.min(height - 1, my * sampleStep);
        const idx = (y * width + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const diff = colorDistance({ r, g, b }, bg);
        const hsv = rgbToHsv(r, g, b);
        const lum = luminance(r, g, b);
        if (diff > 42 && lum > bgLum + 14 && (hsv.s > 0.16 || diff > 75)) {
          mask[my * maskWidth + mx] = 1;
        }
      }
    }

    const visited = new Uint8Array(mask.length);
    const components = [];
    const minArea = Math.max(18, Math.round((maskWidth * maskHeight) * 0.00025));

    for (let y = 0; y < maskHeight; y++) {
      for (let x = 0; x < maskWidth; x++) {
        const start = y * maskWidth + x;
        if (!mask[start] || visited[start]) continue;
        const queue = [start];
        visited[start] = 1;
        let head = 0;
        let area = 0;
        let sumX = 0;
        let sumY = 0;
        let minX = x;
        let maxX = x;
        let minY = y;
        let maxY = y;

        while (head < queue.length) {
          const current = queue[head++];
          const cy = Math.floor(current / maskWidth);
          const cx = current - cy * maskWidth;
          area++;
          sumX += cx;
          sumY += cy;
          minX = Math.min(minX, cx);
          maxX = Math.max(maxX, cx);
          minY = Math.min(minY, cy);
          maxY = Math.max(maxY, cy);

          const neighbors = [
            [cx + 1, cy],
            [cx - 1, cy],
            [cx, cy + 1],
            [cx, cy - 1]
          ];
          for (const [nx, ny] of neighbors) {
            if (nx < 0 || ny < 0 || nx >= maskWidth || ny >= maskHeight) continue;
            const ni = ny * maskWidth + nx;
            if (mask[ni] && !visited[ni]) {
              visited[ni] = 1;
              queue.push(ni);
            }
          }
        }

        if (area < minArea) continue;
        const boxW = maxX - minX + 1;
        const boxH = maxY - minY + 1;
        const ratio = boxW / Math.max(1, boxH);
        const fill = area / Math.max(1, boxW * boxH);
        if (ratio < 0.35 || ratio > 2.6 || fill < 0.24) continue;
        const radius = Math.max(boxW, boxH) * sampleStep * 0.58;
        components.push({
          x: (sumX / area) * sampleStep,
          y: (sumY / area) * sampleStep,
          radius: clamp(radius, 6, Math.min(width, height) / 4),
          area,
          score: area * fill
        });
      }
    }

    return sortSpots(mergeNearbyComponents(components, width, height).slice(0, 3));
  }

  function mergeNearbyComponents(components, width, height) {
    const sorted = components
      .filter((component) => component.x > 3 && component.y > 3 && component.x < width - 3 && component.y < height - 3)
      .sort((a, b) => b.score - a.score);
    const selected = [];
    for (const component of sorted) {
      const tooClose = selected.some((spot) => Math.hypot(spot.x - component.x, spot.y - component.y) < Math.max(spot.radius, component.radius) * 1.35);
      if (!tooClose) selected.push(component);
      if (selected.length >= 6) break;
    }
    return selected.sort((a, b) => b.score - a.score);
  }

  function sortSpots(spots) {
    const cloned = spots.map((spot) => ({ ...spot }));
    if (cloned.length !== 3) {
      return cloned.sort((a, b) => a.y - b.y || a.x - b.x);
    }
    const yValues = cloned.map((spot) => spot.y);
    const verticalSpread = Math.max(...yValues) - Math.min(...yValues);
    const xValues = cloned.map((spot) => spot.x);
    const horizontalSpread = Math.max(...xValues) - Math.min(...xValues);
    if (verticalSpread < horizontalSpread * 0.35) {
      return cloned.sort((a, b) => a.x - b.x);
    }
    const top = cloned.slice().sort((a, b) => a.y - b.y)[0];
    const rest = cloned.filter((spot) => spot !== top).sort((a, b) => a.x - b.x);
    return [top, ...rest];
  }

  function estimateRadiusNear(imageData, x, y) {
    const { width, height, data } = imageData;
    const idx = (Math.round(y) * width + Math.round(x)) * 4;
    const center = { r: data[idx], g: data[idx + 1], b: data[idx + 2] };
    const maxRadius = Math.min(width, height) * 0.16;
    const bg = estimateBlackBackground(imageData, Math.max(1, Math.floor(Math.sqrt((width * height) / 200000))));
    const baseDiff = Math.max(34, colorDistance(center, bg) * 0.45);
    let radius = 0;
    for (let r = 4; r < maxRadius; r += 3) {
      let hits = 0;
      let total = 0;
      for (let a = 0; a < 24; a++) {
        const angle = (Math.PI * 2 * a) / 24;
        const px = Math.round(x + Math.cos(angle) * r);
        const py = Math.round(y + Math.sin(angle) * r);
        if (px < 0 || py < 0 || px >= width || py >= height) continue;
        const pi = (py * width + px) * 4;
        const sample = { r: data[pi], g: data[pi + 1], b: data[pi + 2] };
        if (colorDistance(sample, bg) > baseDiff) hits++;
        total++;
      }
      if (total && hits / total > 0.45) radius = r;
    }
    return radius || null;
  }

  function updateOverlay(key) {
    const stage = stages[key];
    const overlay = stage.overlay;
    overlay.innerHTML = "";
    if (!stage.imageData) return;
    const width = stage.imageData.width;
    const height = stage.imageData.height;
    stage.spots.forEach((spot, index) => {
      const node = document.createElement("div");
      node.className = "spot";
      node.style.left = `${(spot.x / width) * 100}%`;
      node.style.top = `${(spot.y / height) * 100}%`;
      node.style.width = `${(spot.radius * 2 / width) * 100}%`;
      node.style.height = `${(spot.radius * 2 / height) * 100}%`;
      const label = document.createElement("span");
      label.className = "spot-label";
      label.textContent = String(index + 1);
      node.appendChild(label);
      overlay.appendChild(node);
    });
  }

  function extractStageFingerprint(imageData, spots) {
    const bg = estimateBlackBackground(imageData, Math.max(1, Math.floor(Math.sqrt((imageData.width * imageData.height) / 260000))));
    return sortSpots(spots).map((spot, index) => {
      const raw = sampleCircle(imageData, spot);
      const localBg = sampleAnnulus(imageData, spot);
      const background = localBg.count > 80 ? localBg : bg;
      const corrected = {
        r: clamp(Math.round(raw.r - background.r), 0, 255),
        g: clamp(Math.round(raw.g - background.g), 0, 255),
        b: clamp(Math.round(raw.b - background.b), 0, 255)
      };
      const hsv = rgbToHsv(corrected.r, corrected.g, corrected.b);
      const total = Math.max(1, corrected.r + corrected.g + corrected.b);
      return {
        dot: index + 1,
        rgb: roundRgb(raw),
        correctedRgb: corrected,
        normalizedRgb: {
          r: corrected.r / total,
          g: corrected.g / total,
          b: corrected.b / total
        },
        hsv,
        background: roundRgb(background),
        radius: Math.round(spot.radius)
      };
    });
  }

  function sampleCircle(imageData, spot) {
    const { width, height, data } = imageData;
    const radius = Math.max(4, spot.radius * 0.72);
    const minX = Math.max(0, Math.floor(spot.x - radius));
    const maxX = Math.min(width - 1, Math.ceil(spot.x + radius));
    const minY = Math.max(0, Math.floor(spot.y - radius));
    const maxY = Math.min(height - 1, Math.ceil(spot.y + radius));
    let r = 0;
    let g = 0;
    let b = 0;
    let count = 0;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (Math.hypot(x - spot.x, y - spot.y) > radius) continue;
        const idx = (y * width + x) * 4;
        r += data[idx];
        g += data[idx + 1];
        b += data[idx + 2];
        count++;
      }
    }
    return { r: r / count, g: g / count, b: b / count, count };
  }

  function sampleAnnulus(imageData, spot) {
    const { width, height, data } = imageData;
    const inner = spot.radius * 1.22;
    const outer = spot.radius * 1.85;
    const minX = Math.max(0, Math.floor(spot.x - outer));
    const maxX = Math.min(width - 1, Math.ceil(spot.x + outer));
    const minY = Math.max(0, Math.floor(spot.y - outer));
    const maxY = Math.min(height - 1, Math.ceil(spot.y + outer));
    let r = 0;
    let g = 0;
    let b = 0;
    let count = 0;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const d = Math.hypot(x - spot.x, y - spot.y);
        if (d < inner || d > outer) continue;
        const idx = (y * width + x) * 4;
        const lum = luminance(data[idx], data[idx + 1], data[idx + 2]);
        if (lum > 80) continue;
        r += data[idx];
        g += data[idx + 1];
        b += data[idx + 2];
        count++;
      }
    }
    if (!count) return { r: 0, g: 0, b: 0, count: 0 };
    return { r: r / count, g: g / count, b: b / count, count };
  }

  function estimateBlackBackground(imageData, step) {
    const { width, height, data } = imageData;
    const samples = [];
    for (let y = 0; y < height; y += step) {
      for (let x = 0; x < width; x += step) {
        const idx = (y * width + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        samples.push({ r, g, b, lum: luminance(r, g, b) });
      }
    }
    samples.sort((a, b) => a.lum - b.lum);
    const take = Math.max(30, Math.floor(samples.length * 0.2));
    let r = 0;
    let g = 0;
    let b = 0;
    for (let i = 0; i < take; i++) {
      r += samples[i].r;
      g += samples[i].g;
      b += samples[i].b;
    }
    return { r: r / take, g: g / take, b: b / take };
  }

  function updateSampleFeatureView() {
    const fingerprint = getSampleFingerprint(false);
    renderFeatureTable(fingerprint);
  }

  function getSampleFingerprint(requireComplete) {
    const fumed = stages.sampleFumed;
    const after = stages.sampleAfter;
    if (!fumed.imageData || !after.imageData) return null;
    if (fumed.spots.length !== 3 || after.spots.length !== 3) {
      if (requireComplete) throw new Error("Both images must contain 3 located dots.");
      return null;
    }
    return {
      fumed: extractStageFingerprint(fumed.imageData, fumed.spots),
      after: extractStageFingerprint(after.imageData, after.spots),
      createdAt: new Date().toISOString()
    };
  }

  function saveReference() {
    const name = els.gasNameInput.value.trim();
    if (!name) {
      els.resultText.textContent = "Enter a gas name first.";
      return;
    }
    if (!stages.refFumed.fingerprint || !stages.refAfter.fingerprint) {
      els.resultText.textContent = "The reference library requires both fumed and after-air images.";
      return;
    }
    database.push({
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      gas: name,
      fingerprint: {
        fumed: stages.refFumed.fingerprint,
        after: stages.refAfter.fingerprint,
        createdAt: new Date().toISOString()
      }
    });
    saveDatabase();
    renderDatabase();
    els.resultText.textContent = `Saved one two-stage color fingerprint for ${displayGasName(name)}.`;
  }

  function saveSampleAsReference() {
    const name = els.gasNameInput.value.trim();
    if (!name) {
      els.resultText.textContent = "Enter a gas name first.";
      return;
    }
    let fingerprint;
    try {
      fingerprint = getSampleFingerprint(true);
    } catch (error) {
      els.resultText.textContent = error.message;
      return;
    }
    database.push({
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      gas: name,
      fingerprint
    });
    saveDatabase();
    renderDatabase();
    els.resultText.textContent = `Saved the current left-side fingerprint as a reference for ${displayGasName(name)}.`;
  }

  function identifySample() {
    if (!database.length && !hasRangeDatabase() && !hasMixedRangeDatabase()) {
      els.resultText.textContent = "The reference library is empty. Generate the range database or save reference fingerprints first.";
      return;
    }
    let sample;
    try {
      sample = getSampleFingerprint(true);
    } catch (error) {
      els.resultText.textContent = error.message;
      renderGasDetails(null);
      return;
    }
    const candidates = [];
    const singleCandidate = hasRangeDatabase() ? evaluateRangeCandidate(sample, rangeDatabase, "Single-gas range database", "single") : null;
    const mixedCandidate = hasMixedRangeDatabase() ? evaluateRangeCandidate(sample, mixedRangeDatabase, "Binary-mixture range database", "mixed") : null;
    if (singleCandidate) candidates.push(singleCandidate);
    if (mixedCandidate) candidates.push(mixedCandidate.valid ? mixedCandidate : evaluateMixedJointCandidate(sample, mixedCandidate, singleCandidate));
    if (!hasRangeDatabase() && !hasMixedRangeDatabase() && database.length) candidates.push(evaluateLocalCandidate(sample, database));
    const validCandidates = candidates.filter((candidate) => candidate.valid);
    const displayRanked = candidates.flatMap((candidate) => candidate.ranked.slice(0, 5)).sort((a, b) => a.distance - b.distance);
    renderFeatureTable(sample);
    renderRanks(displayRanked);
    const bestCandidate = validCandidates.sort((a, b) => a.best.distance - b.best.distance)[0];
    const best = bestCandidate && bestCandidate.best;
    if (!best) {
      const reason = candidates.map((candidate) => candidate.reason).filter(Boolean).join("; ");
      els.resultText.innerHTML = `No valid paired match was found.<br>${escapeHtml(reason || "No candidate passed the strict pair validation.")}`;
      renderGasDetails(null);
      return;
    }
    const second = bestCandidate.ranked[1];
    const confidence = second ? clamp(Math.round((1 - best.distance / Math.max(second.distance, 0.001)) * 100), 0, 99) : 100;
    const resultType = bestCandidate.type === "mixed" ? "Binary mixture" : "Single gas";
    els.resultText.innerHTML = `Valid paired match: <strong>${escapeHtml(displayGasName(best.gas))}</strong><br>Type: ${resultType}; Source: ${bestCandidate.source}; Confidence approx. ${confidence}%; Combined distance ${best.distance.toFixed(4)}.`;
    renderGasDetails(best.gas);
  }

  function hasRangeDatabase() {
    return Boolean(rangeDatabase && rangeDatabase.gases && Object.keys(rangeDatabase.gases).length);
  }

  function hasMixedRangeDatabase() {
    return Boolean(mixedRangeDatabase && mixedRangeDatabase.gases && Object.keys(mixedRangeDatabase.gases).length);
  }

  function evaluateRangeCandidate(sample, db, source, type) {
    const ranked = rankRangeGases(sample, db).map((item) => ({ ...item, source, type }));
    const pairCheck = validateRangePair(sample, ranked, db, type);
    return {
      valid: pairCheck.valid,
      reason: pairCheck.valid ? "" : `${source}: ${pairCheck.reason}`,
      source,
      type,
      ranked,
      best: ranked[0],
      pairCheck
    };
  }

  function evaluateMixedJointCandidate(sample, strictCandidate, singleCandidate) {
    const ranked = strictCandidate.ranked;
    const combinedBest = ranked[0];
    const secondBest = ranked[1];
    if (!combinedBest || !mixedRangeDatabase || !mixedRangeDatabase.gases[combinedBest.gas]) {
      return strictCandidate;
    }
    const gasData = mixedRangeDatabase.gases[combinedBest.gas];
    const fumedRanked = rankRangeStage(sample, mixedRangeDatabase, "fumed");
    const afterRanked = rankRangeStage(sample, mixedRangeDatabase, "after");
    const fumedDistance = rangeStageDistance(sample, gasData, "fumed");
    const afterDistance = rangeStageDistance(sample, gasData, "after");
    const transitionDistance = rangeTransitionDistance(sample, gasData);
    const margin = secondBest ? secondBest.distance - combinedBest.distance : 999;
    const singleDistance = singleCandidate && singleCandidate.best ? singleCandidate.best.distance : 999;
    const passesJointCheck =
      fumedDistance <= STRICT_STAGE_MAX_DISTANCE &&
      afterDistance <= STRICT_STAGE_MAX_DISTANCE &&
      combinedBest.distance <= MIXED_JOINT_MAX_DISTANCE &&
      transitionDistance <= STRICT_TRANSITION_MAX_DISTANCE &&
      margin >= MIXED_JOINT_MIN_MARGIN &&
      combinedBest.distance <= singleDistance * MIXED_JOINT_SINGLE_DOMINANCE;

    if (!passesJointCheck) {
      return strictCandidate;
    }

    return {
      ...strictCandidate,
      valid: true,
      reason: "",
      source: "Binary-mixture range database (joint validation)",
      best: combinedBest,
      pairCheck: {
        valid: true,
        gas: combinedBest.gas,
        fumedDistance,
        afterDistance,
        transitionDistance,
        margin,
        singleDistance,
        fumedBest: fumedRanked[0],
        afterBest: afterRanked[0],
        jointMode: true
      }
    };
  }

  function evaluateLocalCandidate(sample, entries) {
    const ranked = rankGases(sample, entries).map((item) => ({ ...item, source: "Local reference library", type: "local" }));
    const pairCheck = validateLocalPair(sample, ranked, entries);
    return {
      valid: pairCheck.valid,
      reason: pairCheck.valid ? "" : `Local reference library: ${pairCheck.reason}`,
      source: "Local reference library",
      type: "local",
      ranked,
      best: ranked[0],
      pairCheck
    };
  }

  function rankRangeGases(sample, db) {
    return Object.entries(db.gases)
      .map(([gas, gasData]) => ({
        gas,
        count: countRangeSamples(gasData),
        distance: rangeFingerprintDistance(sample, gasData)
      }))
      .sort((a, b) => a.distance - b.distance);
  }

  function validateRangePair(sample, ranked, db, type) {
    const fumedRanked = rankRangeStage(sample, db, "fumed");
    const afterRanked = rankRangeStage(sample, db, "after");
    const fumedBest = fumedRanked[0];
    const afterBest = afterRanked[0];
    const combinedBest = ranked[0];
    if (!fumedBest || !afterBest || !combinedBest) {
      return { valid: false, reason: "Both stages did not match a valid reference range." };
    }
    const transitionDistance = rangeTransitionDistance(sample, db.gases[combinedBest.gas]);
    const combinedAfterDistance = rangeStageDistance(sample, db.gases[combinedBest.gas], "after");
    if (fumedBest.gas !== afterBest.gas) {
      if (
        type === "single" &&
        fumedBest.gas === combinedBest.gas &&
        fumedBest.distance <= SINGLE_NEAR_TIE_FUMED_MAX &&
        combinedAfterDistance <= SINGLE_NEAR_TIE_AFTER_MAX &&
        combinedBest.distance <= SINGLE_NEAR_TIE_PAIR_MAX &&
        transitionDistance <= SINGLE_NEAR_TIE_TRANSITION_MAX &&
        combinedAfterDistance - afterBest.distance <= SINGLE_NEAR_TIE_MARGIN
      ) {
        return {
          valid: true,
          gas: combinedBest.gas,
          fumedDistance: fumedBest.distance,
          afterDistance: combinedAfterDistance,
          transitionDistance,
          nearTie: true
        };
      }
      return {
        valid: false,
        reason: `The fumed image is closer to ${displayGasName(fumedBest.gas)}, while the after-air image is closer to ${displayGasName(afterBest.gas)}. The two images do not form a strongly paired sample.`
      };
    }
    if (combinedBest.gas !== fumedBest.gas) {
      return {
        valid: false,
        reason: `The single-stage match points to ${displayGasName(fumedBest.gas)}, but the combined fingerprint is closer to ${displayGasName(combinedBest.gas)}. The paired relationship is unstable.`
      };
    }
    if (
      fumedBest.distance > STRICT_STAGE_MAX_DISTANCE ||
      afterBest.distance > STRICT_STAGE_MAX_DISTANCE ||
      combinedBest.distance > STRICT_PAIR_MAX_DISTANCE ||
      transitionDistance > STRICT_TRANSITION_MAX_DISTANCE
    ) {
      return {
        valid: false,
        reason: `Both stages are close to ${displayGasName(combinedBest.gas)}, but one or more strict-pair thresholds were exceeded: fumed ${fumedBest.distance.toFixed(3)}, after air ${afterBest.distance.toFixed(3)}, combined ${combinedBest.distance.toFixed(3)}, transition ${transitionDistance.toFixed(3)}.`
      };
    }
    return {
      valid: true,
      gas: combinedBest.gas,
      fumedDistance: fumedBest.distance,
      afterDistance: afterBest.distance,
      transitionDistance
    };
  }

  function rankRangeStage(sample, db, stageName) {
    return Object.entries(db.gases)
      .map(([gas, gasData]) => ({
        gas,
        count: countRangeSamples(gasData),
        distance: rangeStageDistance(sample, gasData, stageName)
      }))
      .sort((a, b) => a.distance - b.distance);
  }

  function countRangeSamples(gasData) {
    let total = 0;
    ["fumed", "after"].forEach((stage) => {
      ["1", "2", "3"].forEach((dot) => {
        if (gasData[stage] && gasData[stage][dot]) total += gasData[stage][dot].count || 0;
      });
    });
    return total;
  }

  function rangeFingerprintDistance(sample, gasData) {
    return rangeStageDistance(sample, gasData, "fumed") * 0.4 +
      rangeStageDistance(sample, gasData, "after") * 0.4 +
      rangeTransitionDistance(sample, gasData) * 0.2;
  }

  function rangeStageDistance(sample, gasData, stageName) {
    let total = 0;
    let count = 0;
    for (let i = 0; i < 3; i++) {
      const rangeDot = gasData[stageName] && gasData[stageName][String(i + 1)];
      if (!rangeDot) continue;
      total += rangeDotDistance(sample[stageName][i], rangeDot);
      count++;
    }
    return count ? total / count : 999;
  }

  function rangeTransitionDistance(sample, gasData) {
    let total = 0;
    let count = 0;
    for (let i = 0; i < 3; i++) {
      const fumedRange = gasData.fumed && gasData.fumed[String(i + 1)];
      const afterRange = gasData.after && gasData.after[String(i + 1)];
      if (!fumedRange || !afterRange) continue;
      const sampleDelta = {
        r: sample.after[i].correctedRgb.r - sample.fumed[i].correctedRgb.r,
        g: sample.after[i].correctedRgb.g - sample.fumed[i].correctedRgb.g,
        b: sample.after[i].correctedRgb.b - sample.fumed[i].correctedRgb.b,
        h: signedHueDelta(sample.fumed[i].hsv.h, sample.after[i].hsv.h)
      };
      const rangeDelta = {
        r: afterRange.r.mean - fumedRange.r.mean,
        g: afterRange.g.mean - fumedRange.g.mean,
        b: afterRange.b.mean - fumedRange.b.mean,
        h: signedHueDelta(fumedRange.hue.circular_mean, afterRange.hue.circular_mean)
      };
      const rgbDistance = Math.sqrt(
        Math.pow((sampleDelta.r - rangeDelta.r) / 255, 2) +
        Math.pow((sampleDelta.g - rangeDelta.g) / 255, 2) +
        Math.pow((sampleDelta.b - rangeDelta.b) / 255, 2)
      );
      const hueScore = Math.min(Math.abs(sampleDelta.h - rangeDelta.h), 360 - Math.abs(sampleDelta.h - rangeDelta.h)) / 180;
      total += rgbDistance * 0.65 + hueScore * 0.35;
      count++;
    }
    return count ? total / count : 999;
  }

  function rangeDotDistance(dot, rangeDot) {
    const rgb = dot.correctedRgb;
    const rDistance = numericRangeDistance(rgb.r, rangeDot.r);
    const gDistance = numericRangeDistance(rgb.g, rangeDot.g);
    const bDistance = numericRangeDistance(rgb.b, rangeDot.b);
    const hueScore = hueRangeDistanceScore(dot.hsv.h, rangeDot.hue);
    return rDistance * 0.35 + hueScore * 0.45 + gDistance * 0.1 + bDistance * 0.1;
  }

  function numericRangeDistance(value, stat) {
    if (!stat || stat.min == null || stat.max == null) return 99;
    const width = Math.max(1, stat.max - stat.min);
    const outside = value < stat.min ? stat.min - value : value > stat.max ? value - stat.max : 0;
    const center = stat.mean == null ? 0 : Math.abs(value - stat.mean);
    return (outside / width) * 0.7 + (center / width) * 0.3;
  }

  function hueRangeDistanceScore(value, stat) {
    if (!stat || stat.circular_min == null || stat.circular_max == null) return 99;
    const start = stat.circular_min;
    const end = stat.circular_max;
    const arc = Math.max(3, stat.circular_arc || hueDistance(start, end));
    const inside = isHueInCircularRange(value, start, end);
    const outside = inside ? 0 : Math.min(hueDistance(value, start), hueDistance(value, end));
    const center = stat.circular_mean == null ? 0 : hueDistance(value, stat.circular_mean);
    return (outside / arc) * 0.75 + (center / arc) * 0.25;
  }

  function isHueInCircularRange(value, start, end) {
    const v = ((value % 360) + 360) % 360;
    const s = ((start % 360) + 360) % 360;
    const e = ((end % 360) + 360) % 360;
    if (s <= e) return v >= s && v <= e;
    return v >= s || v <= e;
  }

  function rankGases(sample, entries) {
    const bestByGas = new Map();
    entries.forEach((entry) => {
      const distance = fingerprintDistance(sample, entry.fingerprint);
      const current = bestByGas.get(entry.gas);
      if (!current || distance < current.distance) {
        bestByGas.set(entry.gas, { gas: entry.gas, distance, count: 1 });
      } else {
        current.count++;
      }
    });
    entries.forEach((entry) => {
      const current = bestByGas.get(entry.gas);
      if (current) current.count = entries.filter((item) => item.gas === entry.gas).length;
    });
    return Array.from(bestByGas.values()).sort((a, b) => a.distance - b.distance);
  }

  function validateLocalPair(sample, ranked, entries) {
    const fumedRanked = rankLocalStage(sample, entries, "fumed");
    const afterRanked = rankLocalStage(sample, entries, "after");
    const fumedBest = fumedRanked[0];
    const afterBest = afterRanked[0];
    const combinedBest = ranked[0];
    if (!fumedBest || !afterBest || !combinedBest) {
      return { valid: false, reason: "Both stages did not match a valid local reference." };
    }
    if (fumedBest.gas !== afterBest.gas) {
      return {
        valid: false,
        reason: `The fumed image is closer to ${displayGasName(fumedBest.gas)}, while the after-air image is closer to ${displayGasName(afterBest.gas)}. The two images do not form a strongly paired sample.`
      };
    }
    if (combinedBest.gas !== fumedBest.gas) {
      return {
        valid: false,
        reason: `The single-stage match points to ${displayGasName(fumedBest.gas)}, but the combined fingerprint is closer to ${displayGasName(combinedBest.gas)}. The paired relationship is unstable.`
      };
    }
    return { valid: true, gas: combinedBest.gas };
  }

  function rankLocalStage(sample, entries, stageName) {
    const bestByGas = new Map();
    entries.forEach((entry) => {
      const distance = fingerprintStageDistance(sample[stageName], entry.fingerprint[stageName]);
      const current = bestByGas.get(entry.gas);
      if (!current || distance < current.distance) {
        bestByGas.set(entry.gas, { gas: entry.gas, distance, count: 1 });
      }
    });
    entries.forEach((entry) => {
      const current = bestByGas.get(entry.gas);
      if (current) current.count = entries.filter((item) => item.gas === entry.gas).length;
    });
    return Array.from(bestByGas.values()).sort((a, b) => a.distance - b.distance);
  }

  function fingerprintStageDistance(sampleStage, referenceStage) {
    let total = 0;
    for (let i = 0; i < 3; i++) {
      total += dotDistance(sampleStage[i], referenceStage[i]);
    }
    return total / 3;
  }

  function fingerprintDistance(a, b) {
    const stageDistance = (stageName) => {
      let total = 0;
      for (let i = 0; i < 3; i++) {
        total += dotDistance(a[stageName][i], b[stageName][i]);
      }
      return total / 3;
    };
    const deltaDistance = () => {
      let total = 0;
      for (let i = 0; i < 3; i++) {
        const ad = deltaDot(a.fumed[i], a.after[i]);
        const bd = deltaDot(b.fumed[i], b.after[i]);
        const rgb = Math.sqrt(
          Math.pow((ad.r - bd.r) / 255, 2) +
          Math.pow((ad.g - bd.g) / 255, 2) +
          Math.pow((ad.b - bd.b) / 255, 2)
        );
        const hue = hueDistance(ad.h, bd.h) / 180;
        total += rgb * 0.72 + hue * 0.28;
      }
      return total / 3;
    };
    return stageDistance("fumed") * 0.38 + stageDistance("after") * 0.38 + deltaDistance() * 0.24;
  }

  function dotDistance(a, b) {
    const rgb = Math.sqrt(
      Math.pow((a.correctedRgb.r - b.correctedRgb.r) / 255, 2) +
      Math.pow((a.correctedRgb.g - b.correctedRgb.g) / 255, 2) +
      Math.pow((a.correctedRgb.b - b.correctedRgb.b) / 255, 2)
    );
    const nrgb = Math.sqrt(
      Math.pow(a.normalizedRgb.r - b.normalizedRgb.r, 2) +
      Math.pow(a.normalizedRgb.g - b.normalizedRgb.g, 2) +
      Math.pow(a.normalizedRgb.b - b.normalizedRgb.b, 2)
    );
    const hue = hueDistance(a.hsv.h, b.hsv.h) / 180;
    const sat = Math.abs(a.hsv.s - b.hsv.s);
    const val = Math.abs(a.hsv.v - b.hsv.v);
    return rgb * 0.32 + nrgb * 0.26 + hue * 0.26 + sat * 0.08 + val * 0.08;
  }

  function deltaDot(fumed, after) {
    return {
      r: after.correctedRgb.r - fumed.correctedRgb.r,
      g: after.correctedRgb.g - fumed.correctedRgb.g,
      b: after.correctedRgb.b - fumed.correctedRgb.b,
      h: after.hsv.h - fumed.hsv.h
    };
  }

  function renderFeatureTable(fingerprint) {
    const table = els.featureTable;
    table.innerHTML = "";
    if (!fingerprint) {
      table.className = "feature-table empty";
      table.textContent = "No complete fingerprint extracted yet.";
      return;
    }
    table.className = "feature-table";
    const template = document.getElementById("featureRowTemplate");
    [
      ["Fumed", fingerprint.fumed],
      ["After air", fingerprint.after]
    ].forEach(([stageName, dots]) => {
      dots.forEach((dot) => {
        const row = template.content.cloneNode(true);
        row.querySelector(".feature-stage").textContent = stageName;
        row.querySelector(".feature-dot").textContent = `Dot ${dot.dot}`;
        row.querySelector(".swatch").style.background = rgbCss(dot.correctedRgb);
        row.querySelector(".feature-rgb").textContent = `RGB ${dot.correctedRgb.r}, ${dot.correctedRgb.g}, ${dot.correctedRgb.b}`;
        row.querySelector(".feature-hue").textContent = `Hue ${Math.round(dot.hsv.h)}°`;
        table.appendChild(row);
      });
    });
  }

  function renderRanks(ranked) {
    els.rankList.innerHTML = "";
    ranked.slice(0, 5).forEach((item, index) => {
      const node = document.createElement("div");
      node.className = "rank-item";
      const tag = item.type === "mixed" ? "Mixture" : item.type === "single" ? "Single" : "Local";
      node.innerHTML = `<span>${index + 1}. ${escapeHtml(displayGasName(item.gas))} <small>${tag} / ${item.count} sets</small></span><span class="rank-score">${item.distance.toFixed(4)}</span>`;
      els.rankList.appendChild(node);
    });
  }

  function renderGasDetails(gasName) {
    if (!els.gasDetails) return;
    if (!gasName) {
      els.gasDetails.className = "gas-details empty";
      els.gasDetails.textContent = "Detailed gas information will appear after a valid paired match.";
      return;
    }

    if (hasRangeDatabase() && rangeDatabase.gases[gasName]) {
      renderRangeGasDetails(gasName, rangeDatabase.gases[gasName], rangeDatabase);
      return;
    }

    if (hasMixedRangeDatabase() && mixedRangeDatabase.gases[gasName]) {
      renderRangeGasDetails(gasName, mixedRangeDatabase.gases[gasName], mixedRangeDatabase);
      return;
    }

    const localEntries = database.filter((entry) => entry.gas === gasName);
    if (localEntries.length) {
      renderLocalGasDetails(gasName, localEntries);
      return;
    }

    els.gasDetails.className = "gas-details empty";
    els.gasDetails.textContent = `No detailed database record was found for ${displayGasName(gasName)}.`;
  }

  function renderRangeGasDetails(gasName, gasData, sourceDb) {
    const total = countRangeSamples(gasData);
    const metadataHtml = renderGasMetadata(gasName);
    const moleculeHtml = renderMoleculeModel(gasName);
    const formulaHtml = render2DFormulaModel(gasName);
    const rows = [];
    const stageLabels = { fumed: "Fumed", after: "After air" };

    ["fumed", "after"].forEach((stage) => {
      ["1", "2", "3"].forEach((dot) => {
        const item = gasData[stage] && gasData[stage][dot];
        if (!item) return;
        rows.push(`
          <tr>
            <td>${stageLabels[stage] || stage}</td>
            <td>${dot}</td>
            <td>${item.count}</td>
            <td>${formatRange(item.r)}</td>
            <td>${formatRange(item.g)}</td>
            <td>${formatRange(item.b)}</td>
            <td>${formatHueRange(item.hue)}</td>
            <td>${formatNumber(item.hue.circular_mean)}°</td>
          </tr>
        `);
      });
    });

    els.gasDetails.className = "gas-details";
    els.gasDetails.innerHTML = `
      <div class="gas-summary">
        <strong>${escapeHtml(displayGasName(gasName))}</strong>
        <span>Range database samples: ${total}</span>
        <span>Database time: ${escapeHtml(sourceDb.created_at || "")}</span>
      </div>
      ${metadataHtml}
      ${moleculeHtml}
      ${formulaHtml}
      <div class="detail-table-wrap">
        <table class="detail-table">
          <thead>
            <tr>
              <th>Stage</th>
              <th>Dot</th>
              <th>Samples</th>
              <th>R range</th>
              <th>G range</th>
              <th>B range</th>
              <th>Hue range</th>
              <th>Hue mean</th>
            </tr>
          </thead>
          <tbody>${rows.join("")}</tbody>
        </table>
      </div>
    `;
    initializeMoleculeCanvases();
  }

  function renderLocalGasDetails(gasName, entries) {
    const latest = entries[entries.length - 1];
    const metadataHtml = renderGasMetadata(gasName);
    const moleculeHtml = renderMoleculeModel(gasName);
    const formulaHtml = render2DFormulaModel(gasName);
    const rows = [];
    const stageLabels = { fumed: "Fumed", after: "After air" };
    ["fumed", "after"].forEach((stage) => {
      (latest.fingerprint[stage] || []).forEach((dot) => {
        rows.push(`
          <tr>
            <td>${stageLabels[stage] || stage}</td>
            <td>${dot.dot}</td>
            <td>1</td>
            <td>${dot.correctedRgb.r}</td>
            <td>${dot.correctedRgb.g}</td>
            <td>${dot.correctedRgb.b}</td>
            <td>${formatNumber(dot.hsv.h)}°</td>
            <td>${formatNumber(dot.hsv.h)}°</td>
          </tr>
        `);
      });
    });

    els.gasDetails.className = "gas-details";
    els.gasDetails.innerHTML = `
      <div class="gas-summary">
        <strong>${escapeHtml(displayGasName(gasName))}</strong>
        <span>Local reference records: ${entries.length}</span>
        <span>Showing: latest record</span>
      </div>
      ${metadataHtml}
      ${moleculeHtml}
      ${formulaHtml}
      <div class="detail-table-wrap">
        <table class="detail-table">
          <thead>
            <tr>
              <th>Stage</th>
              <th>Dot</th>
              <th>Samples</th>
              <th>R</th>
              <th>G</th>
              <th>B</th>
              <th>Hue</th>
              <th>Hue mean</th>
            </tr>
          </thead>
          <tbody>${rows.join("")}</tbody>
        </table>
      </div>
    `;
    initializeMoleculeCanvases();
  }

  function formatRange(stat) {
    if (!stat || stat.min == null || stat.max == null) return "-";
    return `${formatNumber(stat.min)}-${formatNumber(stat.max)} <small>mean ${formatNumber(stat.mean)} / SD ${formatNumber(stat.std)}</small>`;
  }

  function renderGasMetadata(gasName) {
    const meta = gasMetadata[gasName];
    const mixture = parseMixtureName(gasName);
    if (!meta && mixture) {
      const first = gasMetadata[mixture[0]];
      const second = gasMetadata[mixture[1]];
      return `
        <div class="metadata-grid">
          <div><span>Recognition type</span><strong>Binary mixture</strong></div>
          <div><span>Component A</span><strong>${escapeHtml(displayGasName(mixture[0]))}</strong><small>${escapeHtml(first ? first.formula : "")}</small></div>
          <div><span>Component B</span><strong>${escapeHtml(displayGasName(mixture[1]))}</strong><small>${escapeHtml(second ? second.formula : "")}</small></div>
          <div><span>Mixture name</span><strong>${escapeHtml(displayGasName(gasName))}</strong></div>
          <div><span>A formula</span><strong>${escapeHtml(first ? first.formula : "-")}</strong></div>
          <div><span>B formula</span><strong>${escapeHtml(second ? second.formula : "-")}</strong></div>
          <div><span>A CAS</span><strong>${escapeHtml(first ? first.cas : "-")}</strong></div>
          <div><span>B CAS</span><strong>${escapeHtml(second ? second.cas : "-")}</strong></div>
        </div>
      `;
    }
    if (!meta) {
      return `<div class="metadata-grid"><div><span>Gas name</span><strong>${escapeHtml(displayGasName(gasName))}</strong></div></div>`;
    }
    return `
      <div class="metadata-grid">
        <div><span>English name</span><strong>${escapeHtml(meta.en)}</strong></div>
        <div><span>Formula</span><strong>${escapeHtml(meta.formula)}</strong></div>
        <div><span>CAS</span><strong>${escapeHtml(meta.cas)}</strong></div>
        <div><span>Common name</span><strong>${escapeHtml(meta.aliases)}</strong></div>
        <div><span>Molar mass</span><strong>${escapeHtml(meta.molarMass)}</strong></div>
        <div><span>Density</span><strong>${escapeHtml(meta.density)}</strong><small>${escapeHtml(meta.densityCondition)}</small></div>
        <div><span>Boiling point</span><strong>${escapeHtml(meta.boilingPoint)}</strong><small>${escapeHtml(meta.boilingCondition)}</small></div>
      </div>
    `;
  }

  function renderMoleculeModel(gasName) {
    const mixture = parseMixtureName(gasName);
    if (mixture) {
      const items = mixture.map((component) => `
        <div class="component-model">
          <div class="component-title">${escapeHtml(displayGasName(component))}</div>
          <canvas class="molecule-canvas" data-gas="${escapeHtml(component)}" width="520" height="340" aria-label="${escapeHtml(displayGasName(component))} 3D ball-and-stick model"></canvas>
          ${renderAtomLegend(component)}
        </div>
      `).join("");
      return `
        <div class="molecule-card mixture-model-card">
          <div class="molecule-head">
            <strong>3D Ball-and-Stick Model</strong>
            <span>Both components use MOL coordinates</span>
          </div>
          <div class="mixture-model-grid">${items}</div>
        </div>
      `;
    }
    if (!moleculeModelData(gasName)) return "";
    return `
      <div class="molecule-card">
        <div class="molecule-head">
          <strong>3D Ball-and-Stick Model</strong>
          <span>Generated from MOL coordinates; auto-rotating</span>
        </div>
        <div class="molecule-stage">
          <canvas class="molecule-canvas" data-gas="${escapeHtml(gasName)}" width="720" height="420" aria-label="${escapeHtml(displayGasName(gasName))} 3D ball-and-stick model"></canvas>
          ${renderAtomLegend(gasName)}
        </div>
      </div>
    `;
  }

  function render2DFormulaModel(gasName) {
    const mixture = parseMixtureName(gasName);
    if (mixture) {
      const formulaLabel = mixture.map((component) => {
        const meta = gasMetadata[component];
        return meta ? meta.formula : component;
      }).join(" + ");
      const svgs = mixture.map((component) => `
        <div class="component-formula">
          <div class="component-title">${escapeHtml(displayGasName(component))}</div>
          ${moleculeSvg(component)}
        </div>
      `).join("");
      return `
        <div class="molecule-card formula-card mixture-formula-card">
          <div class="molecule-head">
            <strong>2D Structural Formula</strong>
            <span>ChemDraw style / ${escapeHtml(formulaLabel)}</span>
          </div>
          <div class="mixture-formula-grid">${svgs}</div>
        </div>
      `;
    }
    const svg = moleculeSvg(gasName);
    if (!svg) return "";
    const meta = gasMetadata[gasName];
    const formula = meta && meta.formula ? meta.formula : gasName;
    return `
      <div class="molecule-card formula-card">
        <div class="molecule-head">
          <strong>2D Structural Formula</strong>
          <span>ChemDraw style / ${escapeHtml(formula)}</span>
        </div>
        ${svg}
      </div>
    `;
  }

  function renderAtomLegend(gasName) {
    const model = moleculeModelData(gasName);
    if (!model) return "";
    const counts = model.atoms.reduce((map, atom) => {
      map[atom.element] = (map[atom.element] || 0) + 1;
      return map;
    }, {});
    const rows = ["C", "H", "O", "N", "Cl"]
      .filter((element) => counts[element])
      .map((element) => {
        const info = atomInfo(element);
        return `
          <div class="legend-row">
            <span class="legend-dot" style="background:${info.color}"></span>
            <span class="legend-symbol">${escapeHtml(element)}</span>
            <span class="legend-name">${escapeHtml(info.name)}</span>
            <span class="legend-count">×${counts[element]}</span>
          </div>
        `;
      })
      .join("");
    return `
      <div class="atom-legend">
        <div class="legend-title">Atom Legend</div>
        ${rows}
      </div>
    `;
  }

  function displayGasName(name) {
    if (!name) return "";
    if (name.includes("+")) {
      return name.split("+").map((part) => displayGasName(part.trim())).join(" + ");
    }
    const canonical = canonicalGasName(name);
    const meta = gasMetadata[canonical];
    return gasDisplayNames[canonical] || (meta && meta.en) || name;
  }

  function parseMixtureName(name) {
    if (!name || !name.includes("+")) return null;
    const parts = name.split("+").map((part) => canonicalGasName(part.trim())).filter(Boolean);
    return parts.length === 2 ? parts : null;
  }

  function canonicalGasName(name) {
    const aliases = {
      二氯: "二氯甲烷",
      DCM: "二氯甲烷",
      CH2Cl2: "二氯甲烷",
      THF: "THF",
      丙酮: "丙酮",
      乙腈: "乙腈",
      乙醚: "乙醚",
      氯仿: "氯仿",
      甲苯: "甲苯",
      甲醇: "甲醇"
    };
    return aliases[name] || name;
  }

  function initializeMoleculeCanvases() {
    document.querySelectorAll(".molecule-canvas").forEach((canvas) => {
      if (canvas.dataset.ready === "true") return;
      const gasName = canvas.dataset.gas;
      const model = moleculeModelData(gasName);
      if (!model) return;
      canvas.dataset.ready = "true";
      startMoleculeRenderer(canvas, model);
    });
  }

  function moleculeModelData(gasName) {
    const molModel = window.MOLECULE_MODELS && window.MOLECULE_MODELS[gasName];
    if (molModel) return normalizeMolModel(molModel);
    const models = {
      THF: {
        scale: 58,
        atoms: [
          a("C", -1.10, 0.55, 0.18), a("C", 0, 1.05, -0.12), a("C", 1.10, 0.55, 0.18),
          a("C", 0.78, -0.72, -0.16), a("O", -0.78, -0.72, -0.16),
          a("H", -1.72, 0.78, 0.86), a("H", -1.58, 0.64, -0.70), a("H", 0, 1.82, 0.50), a("H", 0, 1.62, -0.98),
          a("H", 1.72, 0.78, 0.86), a("H", 1.58, 0.64, -0.70), a("H", 1.12, -1.30, 0.58), a("H", 1.22, -1.22, -0.88)
        ],
        bonds: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0], [0, 5], [0, 6], [1, 7], [1, 8], [2, 9], [2, 10], [3, 11], [3, 12]]
      },
      丙酮: {
        scale: 56,
        atoms: [
          a("C", -1.45, 0, 0), a("C", 0, 0, 0), a("O", 0, 1.18, 0.05), a("C", 1.45, 0, 0),
          a("H", -1.90, 0.72, 0.62), a("H", -1.95, -0.78, 0.42), a("H", -1.90, 0.04, -0.82),
          a("H", 1.90, 0.72, 0.62), a("H", 1.95, -0.78, 0.42), a("H", 1.90, 0.04, -0.82)
        ],
        bonds: [[0, 1], [1, 2], [1, 2], [1, 3], [0, 4], [0, 5], [0, 6], [3, 7], [3, 8], [3, 9]]
      },
      乙腈: {
        scale: 64,
        atoms: [
          a("C", -1.25, 0, 0), a("C", 0.08, 0, 0), a("N", 1.38, 0, 0),
          a("H", -1.78, 0.78, 0.48), a("H", -1.80, -0.78, 0.48), a("H", -1.78, 0, -0.82)
        ],
        bonds: [[0, 1], [1, 2], [1, 2], [1, 2], [0, 3], [0, 4], [0, 5]]
      },
      乙醚: {
        scale: 44,
        atoms: [
          a("C", -2.20, -0.30, 0.10), a("C", -1.10, 0.44, -0.08), a("O", 0, -0.08, 0.10),
          a("C", 1.10, 0.44, -0.08), a("C", 2.20, -0.30, 0.10),
          a("H", -2.68, 0.24, 0.82), a("H", -2.78, -1.00, 0.34), a("H", -2.56, 0.12, -0.78),
          a("H", -1.08, 1.22, 0.58), a("H", -1.12, 0.86, -0.98),
          a("H", 1.08, 1.22, 0.58), a("H", 1.12, 0.86, -0.98),
          a("H", 2.68, 0.24, 0.82), a("H", 2.78, -1.00, 0.34), a("H", 2.56, 0.12, -0.78)
        ],
        bonds: [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [0, 6], [0, 7], [1, 8], [1, 9], [3, 10], [3, 11], [4, 12], [4, 13], [4, 14]]
      },
      二氯甲烷: {
        scale: 72,
        atoms: [
          a("C", 0, 0, 0), a("Cl", -1.18, 0.82, 0.22), a("Cl", 1.18, 0.82, 0.22),
          a("H", -0.82, -0.92, -0.25), a("H", 0.82, -0.92, -0.25)
        ],
        bonds: [[0, 1], [0, 2], [0, 3], [0, 4]]
      },
      氯仿: {
        scale: 68,
        atoms: [
          a("C", 0, 0, 0), a("Cl", -1.18, 0.82, 0.22), a("Cl", 1.18, 0.82, 0.22),
          a("Cl", -0.82, -0.92, -0.25), a("H", 0.82, -0.92, -0.25)
        ],
        bonds: [[0, 1], [0, 2], [0, 3], [0, 4]]
      },
      甲苯: {
        scale: 46,
        atoms: [
          a("C", 0, 1.18, 0), a("C", 1.02, 0.59, 0.04), a("C", 1.02, -0.59, 0),
          a("C", 0, -1.18, -0.04), a("C", -1.02, -0.59, 0), a("C", -1.02, 0.59, 0.04),
          a("C", 0, 2.50, 0.12),
          a("H", 1.90, 1.08, 0.16), a("H", 1.90, -1.08, 0.04), a("H", 0, -2.20, -0.12),
          a("H", -1.90, -1.08, 0.04), a("H", -1.90, 1.08, 0.16),
          a("H", -0.72, 3.06, 0.70), a("H", 0.72, 3.06, 0.70), a("H", 0, 3.06, -0.74)
        ],
        bonds: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [0, 6], [0, 1], [2, 3], [4, 5], [1, 7], [2, 8], [3, 9], [4, 10], [5, 11], [6, 12], [6, 13], [6, 14]]
      },
      甲醇: {
        scale: 64,
        atoms: [
          a("C", -0.78, 0, 0), a("O", 0.60, 0, 0), a("H", 1.52, 0.44, 0),
          a("H", -1.22, 0.82, 0.52), a("H", -1.30, -0.78, 0.42), a("H", -1.22, 0.02, -0.82)
        ],
        bonds: [[0, 1], [1, 2], [0, 3], [0, 4], [0, 5]]
      }
    };
    return models[gasName] || null;
  }

  function normalizeMolModel(rawModel) {
    const center = rawModel.atoms.reduce((sum, atom) => {
      sum.x += atom.x;
      sum.y += atom.y;
      sum.z += atom.z;
      return sum;
    }, { x: 0, y: 0, z: 0 });
    center.x /= rawModel.atoms.length;
    center.y /= rawModel.atoms.length;
    center.z /= rawModel.atoms.length;

    const atoms = rawModel.atoms.map((atom) => ({
      element: atom.element,
      x: atom.x - center.x,
      y: atom.y - center.y,
      z: atom.z - center.z
    }));
    const maxDistance = Math.max(...atoms.map((atom) => Math.hypot(atom.x, atom.y, atom.z)), 1);
    const bonds = [];
    rawModel.bonds.forEach((bond) => {
      for (let index = 0; index < Math.max(1, bond.order || 1); index++) {
        bonds.push([bond.a, bond.b]);
      }
    });
    return {
      source: rawModel.source,
      scale: clamp(122 / maxDistance, 42, 78),
      atoms,
      bonds
    };
  }

  function a(element, x, y, z) {
    return { element, x, y, z };
  }

  function atomInfo(element) {
    const info = {
      C: { name: "Carbon", color: "#3b4145" },
      H: { name: "Hydrogen", color: "#f4f7f7" },
      O: { name: "Oxygen", color: "#e33f3f" },
      N: { name: "Nitrogen", color: "#2d6dff" },
      Cl: { name: "Chlorine", color: "#54c954" }
    };
    return info[element] || { name: element, color: "#9ba6b2" };
  }

  function startMoleculeRenderer(canvas, model) {
    const ctx = canvas.getContext("2d");
    const atomStyles = {
      C: { color: "#3b4145", highlight: "#c0c9ce", radius: 15, label: false },
      H: { color: "#f4f7f7", highlight: "#ffffff", radius: 8, label: false },
      O: { color: "#e33f3f", highlight: "#ffc2ba", radius: 16, label: false },
      N: { color: "#2d6dff", highlight: "#bfd4ff", radius: 16, label: false },
      Cl: { color: "#54c954", highlight: "#c6ffc6", radius: 19, label: false }
    };
    let frame = 0;

    function draw() {
      if (!canvas.isConnected) return;
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const width = Math.max(320, Math.round(rect.width * dpr));
      const height = Math.max(180, Math.round(rect.height * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cssWidth = width / dpr;
      const cssHeight = height / dpr;
      ctx.clearRect(0, 0, cssWidth, cssHeight);
      drawMoleculeBackground(ctx, cssWidth, cssHeight);

      const angleY = frame * 0.012;
      const angleX = -0.38 + Math.sin(frame * 0.008) * 0.12;
      const renderScale = Math.min(model.scale, cssWidth * 0.22, cssHeight * 0.26);
      const projected = model.atoms.map((atom) => projectAtom(atom, angleX, angleY, renderScale, cssWidth, cssHeight));
      const items = [];
      model.bonds.forEach((bond, index) => {
        const p1 = projected[bond[0]];
        const p2 = projected[bond[1]];
        const offset = duplicatedBondOffset(model.bonds, bond, index, p1, p2);
        items.push({ type: "bond", z: (p1.z + p2.z) / 2, p1, p2, offset });
      });
      projected.forEach((point, index) => items.push({ type: "atom", z: point.z, point, atom: model.atoms[index] }));
      items.sort((left, right) => left.z - right.z);
      items.forEach((item) => {
        if (item.type === "bond") drawBond(ctx, item.p1, item.p2, item.offset);
        else drawAtom(ctx, item.point, atomStyles[item.atom.element] || atomStyles.C, item.atom.element);
      });
      frame++;
      requestAnimationFrame(draw);
    }
    draw();
  }

  function projectAtom(atom, angleX, angleY, scale, width, height) {
    const cosY = Math.cos(angleY);
    const sinY = Math.sin(angleY);
    const cosX = Math.cos(angleX);
    const sinX = Math.sin(angleX);
    const x1 = atom.x * cosY + atom.z * sinY;
    const z1 = -atom.x * sinY + atom.z * cosY;
    const y1 = atom.y * cosX - z1 * sinX;
    const z2 = atom.y * sinX + z1 * cosX;
    const perspective = 2.9 / (2.9 - z2 * 0.38);
    return {
      x: width / 2 + x1 * scale * perspective,
      y: height / 2 - y1 * scale * perspective,
      z: z2,
      perspective
    };
  }

  function duplicatedBondOffset(bonds, bond, index, p1, p2) {
    const same = bonds
      .map((candidate, candidateIndex) => ({ candidate, candidateIndex }))
      .filter(({ candidate }) => candidate[0] === bond[0] && candidate[1] === bond[1]);
    if (same.length <= 1) return { x: 0, y: 0 };
    const order = same.findIndex(({ candidateIndex }) => candidateIndex === index);
    const center = (same.length - 1) / 2;
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const length = Math.max(1, Math.hypot(dx, dy));
    const spacing = 5;
    return {
      x: (-dy / length) * (order - center) * spacing,
      y: (dx / length) * (order - center) * spacing
    };
  }

  function drawMoleculeBackground(ctx, width, height) {
    const gradient = ctx.createRadialGradient(width * 0.48, height * 0.35, 18, width * 0.5, height * 0.55, Math.max(width, height) * 0.72);
    gradient.addColorStop(0, "#1b2225");
    gradient.addColorStop(0.55, "#0d1112");
    gradient.addColorStop(1, "#050606");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
    ctx.beginPath();
    ctx.ellipse(width / 2, height * 0.78, width * 0.28, height * 0.055, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawBond(ctx, p1, p2, offset) {
    ctx.save();
    ctx.strokeStyle = "rgba(188, 199, 204, 0.92)";
    ctx.lineWidth = 6 * ((p1.perspective + p2.perspective) / 2);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(p1.x + offset.x, p1.y + offset.y);
    ctx.lineTo(p2.x + offset.x, p2.y + offset.y);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  function drawAtom(ctx, point, style, label) {
    const radius = style.radius * point.perspective;
    const gradient = ctx.createRadialGradient(point.x - radius * 0.36, point.y - radius * 0.42, radius * 0.12, point.x, point.y, radius);
    gradient.addColorStop(0, style.highlight);
    gradient.addColorStop(0.28, style.color);
    gradient.addColorStop(1, "#050606");
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = "rgba(255, 255, 255, 0.30)";
    ctx.lineWidth = 1;
    ctx.stroke();
    if (style.label) {
      ctx.fillStyle = "#061012";
      ctx.font = `700 ${Math.max(9, radius * 0.62)}px "Segoe UI", Arial, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, point.x, point.y + 0.5);
    }
    ctx.restore();
  }

  function moleculeSvg(gasName) {
    const common = 'class="molecule-svg" viewBox="0 0 360 220" role="img" aria-label="2D structural formula"';
    const svgs = {
      THF: `
        <svg ${common}>
          <polyline class="bond" points="180,48 255,102 226,168 134,168 105,102 180,48"/>
          <circle class="atom-bg" cx="180" cy="48" r="2"/>
          <circle class="atom-bg" cx="255" cy="102" r="2"/>
          <circle class="atom-bg" cx="226" cy="168" r="2"/>
          <circle class="atom-bg" cx="105" cy="102" r="2"/>
          <text class="atom atom-o" x="134" y="174">O</text>
          <text class="model-caption" x="180" y="205">Tetrahydrofuran</text>
        </svg>
      `,
      丙酮: `
        <svg ${common}>
          <line class="bond" x1="82" y1="122" x2="178" y2="122"/>
          <line class="bond" x1="182" y1="122" x2="278" y2="122"/>
          <line class="bond double" x1="172" y1="116" x2="172" y2="50"/>
          <line class="bond double" x1="188" y1="116" x2="188" y2="50"/>
          <text class="atom atom-c" x="50" y="127">CH₃</text>
          <text class="atom atom-o" x="180" y="38">O</text>
          <text class="atom atom-c" x="310" y="127">CH₃</text>
          <text class="model-caption" x="180" y="190">Acetone</text>
        </svg>
      `,
      乙腈: `
        <svg ${common}>
          <line class="bond" x1="74" y1="112" x2="158" y2="112"/>
          <line class="bond triple" x1="158" y1="102" x2="270" y2="102"/>
          <line class="bond triple" x1="158" y1="112" x2="270" y2="112"/>
          <line class="bond triple" x1="158" y1="122" x2="270" y2="122"/>
          <text class="atom atom-c" x="42" y="117">CH₃</text>
          <text class="atom atom-n" x="294" y="117">N</text>
          <text class="model-caption" x="180" y="190">Acetonitrile</text>
        </svg>
      `,
      乙醚: `
        <svg ${common}>
          <polyline class="bond" points="48,128 112,88 166,116"/>
          <line class="bond" x1="194" y1="116" x2="248" y2="88"/>
          <polyline class="bond" points="248,88 312,128"/>
          <text class="atom atom-o" x="180" y="121">O</text>
          <text class="model-caption" x="180" y="190">Diethyl ether</text>
        </svg>
      `,
      二氯甲烷: `
        <svg ${common}>
          <line class="bond" x1="180" y1="104" x2="104" y2="58"/>
          <line class="bond" x1="180" y1="104" x2="256" y2="58"/>
          <line class="bond wedge" x1="180" y1="104" x2="112" y2="160"/>
          <line class="bond dash" x1="180" y1="104" x2="248" y2="160"/>
          <text class="atom atom-c" x="180" y="110">C</text>
          <text class="atom atom-cl" x="78" y="52">Cl</text>
          <text class="atom atom-cl" x="282" y="52">Cl</text>
          <text class="atom atom-h" x="92" y="177">H</text>
          <text class="atom atom-h" x="268" y="177">H</text>
          <text class="model-caption" x="180" y="205">Dichloromethane</text>
        </svg>
      `,
      氯仿: `
        <svg ${common}>
          <line class="bond" x1="180" y1="104" x2="104" y2="58"/>
          <line class="bond" x1="180" y1="104" x2="256" y2="58"/>
          <line class="bond wedge" x1="180" y1="104" x2="112" y2="160"/>
          <line class="bond dash" x1="180" y1="104" x2="248" y2="160"/>
          <text class="atom atom-c" x="180" y="110">C</text>
          <text class="atom atom-cl" x="78" y="52">Cl</text>
          <text class="atom atom-cl" x="282" y="52">Cl</text>
          <text class="atom atom-cl" x="88" y="177">Cl</text>
          <text class="atom atom-h" x="268" y="177">H</text>
          <text class="model-caption" x="180" y="205">Chloroform</text>
        </svg>
      `,
      甲苯: `
        <svg ${common}>
          <polygon class="bond ring" points="180,42 248,82 248,158 180,198 112,158 112,82"/>
          <line class="bond double" x1="194" y1="61" x2="232" y2="84"/>
          <line class="bond double" x1="232" y1="154" x2="194" y2="177"/>
          <line class="bond double" x1="128" y1="151" x2="128" y2="89"/>
          <line class="bond" x1="180" y1="42" x2="180" y2="16"/>
          <text class="atom atom-c" x="180" y="9">CH₃</text>
          <text class="model-caption" x="180" y="214">Toluene</text>
        </svg>
      `,
      甲醇: `
        <svg ${common}>
          <line class="bond" x1="82" y1="116" x2="172" y2="116"/>
          <line class="bond" x1="192" y1="116" x2="258" y2="116"/>
          <text class="atom atom-c" x="48" y="121">CH₃</text>
          <text class="atom atom-o" x="182" y="121">O</text>
          <text class="atom atom-h" x="282" y="121">H</text>
          <text class="model-caption" x="180" y="190">Methanol</text>
        </svg>
      `
    };
    return svgs[gasName] || "";
  }

  function formatHueRange(stat) {
    if (!stat || stat.circular_min == null || stat.circular_max == null) return "-";
    return `${formatNumber(stat.circular_min)}-${formatNumber(stat.circular_max)}° <small>arc ${formatNumber(stat.circular_arc)}° / SD ${formatNumber(stat.std)}</small>`;
  }

  function formatNumber(value) {
    if (value == null || Number.isNaN(Number(value))) return "-";
    return Number(value).toFixed(1);
  }

  function renderDatabase() {
    const rangeCount = hasRangeDatabase() ? Object.keys(rangeDatabase.gases).length : 0;
    const mixedCount = hasMixedRangeDatabase() ? Object.keys(mixedRangeDatabase.gases).length : 0;
    els.dbStatus.textContent = `Single gases: ${rangeCount}; mixtures: ${mixedCount}; local records: ${database.length}`;
    if (!database.length) {
      els.libraryList.className = "library-list empty";
      els.libraryList.textContent = "The reference library is empty.";
      return;
    }
    els.libraryList.className = "library-list";
    els.libraryList.innerHTML = "";
    database.forEach((entry) => {
      const node = document.createElement("div");
      node.className = "library-entry";
      const date = entry.fingerprint && entry.fingerprint.createdAt ? new Date(entry.fingerprint.createdAt).toLocaleString() : "";
      node.innerHTML = `<div><strong>${escapeHtml(displayGasName(entry.gas))}</strong><span>${date}</span></div>`;
      const button = document.createElement("button");
      button.className = "delete-btn";
      button.type = "button";
      button.textContent = "Remove";
      button.addEventListener("click", () => {
        database = database.filter((item) => item.id !== entry.id);
        saveDatabase();
        renderDatabase();
      });
      node.appendChild(button);
      els.libraryList.appendChild(node);
    });
  }

  function exportDatabase() {
    const blob = new Blob([JSON.stringify({ version: 1, entries: database }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `voc-color-fingerprint-db-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function importDatabase(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const entries = Array.isArray(parsed) ? parsed : parsed.entries;
        if (!Array.isArray(entries)) throw new Error("Invalid JSON format");
        database = entries.filter((entry) => entry.gas && entry.fingerprint);
        saveDatabase();
        renderDatabase();
        els.resultText.textContent = `Imported ${database.length} reference fingerprints.`;
      } catch (error) {
        els.resultText.textContent = `Import failed: ${error.message}`;
      }
    };
    reader.readAsText(file, "utf-8");
  }

  async function copySampleFingerprint() {
    const fingerprint = getSampleFingerprint(false);
    if (!fingerprint) {
      els.resultText.textContent = "There is no complete unknown-sample fingerprint yet.";
      return;
    }
    const text = JSON.stringify(fingerprint, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      els.resultText.textContent = "Current color fingerprint copied.";
    } catch (_error) {
      els.resultText.textContent = text;
    }
  }

  function loadDatabase() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (_error) {
      return [];
    }
  }

  function saveDatabase() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(database));
  }

  function setStateText(key, text) {
    const state = document.getElementById(`${key}State`);
    if (state) state.textContent = text;
  }

  function roundRgb(rgb) {
    return {
      r: Math.round(rgb.r),
      g: Math.round(rgb.g),
      b: Math.round(rgb.b),
      count: rgb.count || undefined
    };
  }

  function rgbToHsv(r, g, b) {
    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    let h = 0;
    if (d !== 0) {
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    return { h, s: max === 0 ? 0 : d / max, v: max };
  }

  function hueDistance(a, b) {
    const d = Math.abs((((a - b) % 360) + 540) % 360 - 180);
    return d;
  }

  function signedHueDelta(from, to) {
    return ((((to - from) % 360) + 540) % 360) - 180;
  }

  function colorDistance(a, b) {
    return Math.sqrt(Math.pow(a.r - b.r, 2) + Math.pow(a.g - b.g, 2) + Math.pow(a.b - b.b, 2));
  }

  function luminance(r, g, b) {
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function rgbCss(rgb) {
    return `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }
})();
