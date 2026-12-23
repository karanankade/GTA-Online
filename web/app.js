const DB_NAME = 'gta-vc-assets';
const DB_VERSION = 1;
const STORE_NAME = 'files';
const MAX_IDB_FILE_BYTES = 32 * 1024 * 1024;
const FETCH_CONCURRENCY = 12;

const launcherEl = document.getElementById('launcher');
const launcherCardEl = document.getElementById('launcher-card');
const loadingOverlayEl = document.getElementById('loading-overlay');
const loadingStageEl = document.getElementById('loading-stage');
const loadingCountEl = document.getElementById('loading-count');
const loadingBytesEl = document.getElementById('loading-bytes');

const readinessSummaryEl = document.getElementById('readiness-summary');
const engineStatusEl = document.getElementById('engine-status');
const manifestStatusEl = document.getElementById('manifest-status');
const sabStatusEl = document.getElementById('sab-status');
const webglStatusEl = document.getElementById('webgl-status');

const tileEngineEl = document.getElementById('tile-engine');
const tileManifestEl = document.getElementById('tile-manifest');
const tileSabEl = document.getElementById('tile-sab');
const tileWebglEl = document.getElementById('tile-webgl');

const includeAudioEl = document.getElementById('include-audio');
const includeUserfilesEl = document.getElementById('include-userfiles');
const audioMetaEl = document.getElementById('audio-meta');
const userfilesMetaEl = document.getElementById('userfiles-meta');
const selectedSummaryEl = document.getElementById('selected-summary');
const manifestTotalPillEl = document.getElementById('manifest-total-pill');

const breakdownEls = {
  core: {
    bar: document.getElementById('breakdown-bar-core'),
    row: document.getElementById('breakdown-row-core'),
    val: document.getElementById('breakdown-core-val'),
  },
  audio: {
    bar: document.getElementById('breakdown-bar-audio'),
    row: document.getElementById('breakdown-row-audio'),
    val: document.getElementById('breakdown-audio-val'),
  },
  movie: {
    bar: document.getElementById('breakdown-bar-movie'),
    row: document.getElementById('breakdown-row-movie'),
    val: document.getElementById('breakdown-movie-val'),
  },
  userfiles: {
    bar: document.getElementById('breakdown-bar-userfiles'),
    row: document.getElementById('breakdown-row-userfiles'),
    val: document.getElementById('breakdown-userfiles-val'),
  },
};

const progressWrapEl = document.getElementById('progress-wrap');
const progressLabelEl = document.getElementById('progress-label');
const progressPctEl = document.getElementById('progress-pct');
const progressFillEl = document.getElementById('progress-fill');
const launchBtn = document.getElementById('launch-btn');
const launchBtnLabelEl = document.getElementById('launch-btn-label');
const launchBtnSizeEl = document.getElementById('launch-btn-size');
const clearCacheBtn = document.getElementById('clear-cache-btn');
const logEl = document.getElementById('log');
const gameContainerEl = document.getElementById('game-container');
const canvasEl = document.getElementById('canvas');
const errorBannerEl = document.getElementById('error-banner');

let manifestData = null;
let categoryStats = null;

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function log(msg) {
  const line = `[${new Date().toLocaleTimeString()}] ${msg}\n`;
  logEl.textContent += line;
  logEl.scrollTop = logEl.scrollHeight;
}

function showGameError(msg) {
  errorBannerEl.hidden = false;
  errorBannerEl.textContent += `${msg}\n`;
  log(msg);
}

window.addEventListener('error', (e) => {
  showGameError(`Uncaught error: ${e.message || e.error}`);
});

window.addEventListener('unhandledrejection', (e) => {
  showGameError(`Unhandled rejection: ${e.reason?.message || e.reason}`);
});

function setStatusTile(valueEl, tileEl, ok, text) {
  valueEl.textContent = text;
  valueEl.className = `value ${ok ? 'ok' : 'err'}`;
  tileEl.classList.toggle('state-ok', ok);
  tileEl.classList.toggle('state-err', !ok);
}

function checkWebGL2() {
  try {
    const testCanvas = document.createElement('canvas');
    const gl = testCanvas.getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function computeCategoryStats(files) {
  const stats = {
    core: { count: 0, bytes: 0 },
    audio: { count: 0, bytes: 0 },
    movie: { count: 0, bytes: 0 },
    userfiles: { count: 0, bytes: 0 },
  };
  for (const file of files) {
    const key = stats[file.category] ? file.category : 'core';
    stats[key].count++;
    stats[key].bytes += file.size || 0;
  }
  return stats;
}

function updateBreakdownUI() {
  if (!manifestData || !categoryStats) return;

  const includeAudio = includeAudioEl.checked;
  const includeUserfiles = includeUserfilesEl.checked;
  const totalBytes = manifestData.totalBytes || 1;

  for (const [key, stat] of Object.entries(categoryStats)) {
    const els = breakdownEls[key];
    if (!els) continue;
    const pct = totalBytes > 0 ? (stat.bytes / totalBytes) * 100 : 0;
    els.bar.hidden = stat.bytes <= 0;
    els.bar.style.width = stat.bytes > 0 ? `${Math.max(pct, 1.2)}%` : '0%';
    els.val.textContent = stat.count > 0 ? `${formatBytes(stat.bytes)} · ${stat.count}` : '0 files';

    const excluded =
      (key === 'audio' && !includeAudio) || (key === 'userfiles' && !includeUserfiles);
    els.bar.classList.toggle('is-excluded', excluded);
    els.row.classList.toggle('is-excluded', excluded);
  }

  const audioStat = categoryStats.audio;
  audioMetaEl.textContent =
    audioStat.count > 0
      ? `${audioStat.count.toLocaleString()} files · ${formatBytes(audioStat.bytes)}`
      : 'No audio files found';

  const userStat = categoryStats.userfiles;
  userfilesMetaEl.textContent =
    userStat.count > 0
      ? `${userStat.count.toLocaleString()} files · ${formatBytes(userStat.bytes)}`
      : 'No savegames in folder yet';

  let selectedCount = categoryStats.core.count + categoryStats.movie.count;
  let selectedBytes = categoryStats.core.bytes + categoryStats.movie.bytes;
  if (includeAudio) {
    selectedCount += audioStat.count;
    selectedBytes += audioStat.bytes;
  }
  if (includeUserfiles) {
    selectedCount += userStat.count;
    selectedBytes += userStat.bytes;
  }

  selectedSummaryEl.textContent = `${selectedCount.toLocaleString()} files`;
  manifestTotalPillEl.textContent = `${formatBytes(manifestData.totalBytes)} total`;
  launchBtnSizeEl.hidden = false;
  launchBtnSizeEl.textContent = formatBytes(selectedBytes);
}

function setLoadingVisible(visible) {
  launcherCardEl.classList.toggle('is-dimmed', visible);
  loadingOverlayEl.hidden = !visible;
}

function setProgress(label, current, total, { stage, countText } = {}) {
  progressWrapEl.hidden = false;
  const pct = total > 0 ? Math.min(100, Math.round((current / total) * 100)) : 0;
  progressLabelEl.textContent = label;
  progressPctEl.textContent = `${pct}%`;
  progressFillEl.style.width = `${pct}%`;
  if (stage) {
    loadingStageEl.textContent = stage;
  }
  if (countText) {
    loadingCountEl.textContent = countText;
  }
  loadingBytesEl.textContent = `${formatBytes(current)} / ${formatBytes(total)}`;
}

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(resolve));
}

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbGet(db, key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

function idbPut(db, key, value) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const req = tx.objectStore(STORE_NAME).put(value, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

function ensureDir(FS, dirPath) {
  if (typeof FS.mkdirTree === 'function') {
    FS.mkdirTree(dirPath);
    return;
  }
  const parts = dirPath.split('/').filter(Boolean);
  let cur = '';
  for (const part of parts) {
    cur += `/${part}`;
    try {
      FS.mkdir(cur);
    } catch {
      // Directory already exists
    }
  }
}

async function fetchAllAssets(selectedFiles, db) {
  const totalBytes = selectedFiles.reduce((acc, f) => acc + f.size, 0);
  let loadedBytes = 0;
  let completedCount = 0;
  let cacheHits = 0;
  const cachedBuffers = new Map();
  let nextIdx = 0;

  setProgress('Preparing asset stream…', 0, totalBytes, {
    stage: 'Stage 1 of 3 • Loading Assets',
    countText: `0 / ${selectedFiles.length.toLocaleString()} files`,
  });

  async function worker() {
    while (nextIdx < selectedFiles.length) {
      const idx = nextIdx++;
      const file = selectedFiles[idx];
      let buf = null;

      if (db && file.size <= MAX_IDB_FILE_BYTES) {
        try {
          buf = await idbGet(db, file.url);
        } catch {
          buf = null;
        }
      }

      if (buf) {
        cacheHits++;
      } else {
        const res = await fetch(file.url);
        if (!res.ok) {
          throw new Error(`Failed to fetch ${file.url}: ${res.status}`);
        }
        buf = await res.arrayBuffer();
        if (db && file.size <= MAX_IDB_FILE_BYTES) {
          try {
            await idbPut(db, file.url, buf);
          } catch {
            // Ignore IDB quota/storage errors so game still launches
          }
        }
      }

      cachedBuffers.set(file, new Uint8Array(buf));
      loadedBytes += file.size;
      completedCount++;
      if (
        completedCount === 1 ||
        completedCount % 8 === 0 ||
        completedCount === selectedFiles.length
      ) {
        setProgress(file.path, loadedBytes, totalBytes, {
          stage: 'Stage 1 of 3 • Loading Assets',
          countText: `${completedCount.toLocaleString()} / ${selectedFiles.length.toLocaleString()} files`,
        });
      }
    }
  }

  const workers = Array.from(
    { length: Math.min(FETCH_CONCURRENCY, selectedFiles.length) },
    () => worker()
  );
  await Promise.all(workers);
  return { cachedBuffers, totalBytes, cacheHits };
}

async function init() {
  const sabAvailable = typeof SharedArrayBuffer !== 'undefined';
  setStatusTile(sabStatusEl, tileSabEl, sabAvailable, sabAvailable ? 'Available' : 'Unavailable');

  const webgl2Available = checkWebGL2();
  setStatusTile(
    webglStatusEl,
    tileWebglEl,
    webgl2Available,
    webgl2Available ? 'Supported' : 'Unavailable'
  );

  try {
    const statusRes = await fetch('/api/status');
    const status = await statusRes.json();

    const engineOk = Boolean(status.hasJs && status.hasWasm);
    setStatusTile(engineStatusEl, tileEngineEl, engineOk, engineOk ? 'Ready' : 'Missing WASM');

    const manifestOk = Boolean(status.manifestReady);
    setStatusTile(manifestStatusEl, tileManifestEl, manifestOk, manifestOk ? 'Ready' : 'Missing');

    if (status.manifestReady) {
      const mRes = await fetch('/assets-manifest.json');
      manifestData = await mRes.json();
      categoryStats = computeCategoryStats(manifestData.files || []);
      updateBreakdownUI();
      log(
        `Manifest loaded: ${manifestData.totalFiles.toLocaleString()} files (${formatBytes(
          manifestData.totalBytes
        )})`
      );
    }

    const checks = [engineOk, manifestOk, sabAvailable, webgl2Available];
    const passCount = checks.filter(Boolean).length;
    readinessSummaryEl.textContent =
      passCount === checks.length ? 'All systems ready' : `${passCount}/${checks.length} ready`;
    readinessSummaryEl.className = `section-pill ${passCount === checks.length ? 'ok' : 'err'}`;

    launchBtn.disabled = !(status.ready && manifestData);
  } catch (err) {
    setStatusTile(engineStatusEl, tileEngineEl, false, 'Offline');
    setStatusTile(manifestStatusEl, tileManifestEl, false, 'Offline');
    readinessSummaryEl.textContent = 'Server error';
    readinessSummaryEl.className = 'section-pill err';
    log(`Initialization failed: ${err.message}`);
  }
}

includeAudioEl.addEventListener('change', updateBreakdownUI);
includeUserfilesEl.addEventListener('change', updateBreakdownUI);

clearCacheBtn.addEventListener('click', async () => {
  clearCacheBtn.disabled = true;
  try {
    await new Promise((resolve, reject) => {
      const req = indexedDB.deleteDatabase(DB_NAME);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    log('IndexedDB asset cache cleared.');
  } catch (err) {
    log(`Failed to clear cache: ${err?.message || err}`);
  } finally {
    clearCacheBtn.disabled = false;
  }
});

launchBtn.addEventListener('click', async () => {
  if (!manifestData) return;
  launchBtn.disabled = true;
  launchBtnLabelEl.textContent = 'Launching…';
  setLoadingVisible(true);

  try {
    const includeAudio = includeAudioEl.checked;
    const includeUserfiles = includeUserfilesEl.checked;

    const selectedFiles = manifestData.files.filter((f) => {
      if (f.category === 'audio' && !includeAudio) return false;
      if (f.category === 'userfiles' && !includeUserfiles) return false;
      return true;
    });

    let db = null;
    try {
      db = await openDb();
    } catch {
      db = null;
    }

    log(`Preparing ${selectedFiles.length.toLocaleString()} files...`);
    const { cachedBuffers, totalBytes, cacheHits } = await fetchAllAssets(selectedFiles, db);
    log(
      `Assets ready: ${cacheHits.toLocaleString()} from cache, ${(
        selectedFiles.length - cacheHits
      ).toLocaleString()} fetched.`
    );

    log('Loading WebAssembly module /wasm/reVC.js...');
    setProgress('Loading /wasm/reVC.js…', totalBytes, totalBytes, {
      stage: 'Stage 2 of 3 • Initializing WASM Engine',
      countText: `${selectedFiles.length.toLocaleString()} files buffered`,
    });
    await nextFrame();

    const { default: createReVC } = await import('/wasm/reVC.js');

    setProgress('Mounting virtual filesystem (/vc)…', totalBytes, totalBytes, {
      stage: 'Stage 3 of 3 • Starting Game',
      countText: 'Preparing WebGL 2 canvas',
    });
    await nextFrame();

    canvasEl.width = Math.max(window.innerWidth || 1280, 640);
    canvasEl.height = Math.max(window.innerHeight || 720, 480);

    launcherEl.hidden = true;
    gameContainerEl.hidden = false;

    const config = {
      canvas: canvasEl,
      arguments: [],
      locateFile: (file) => `/wasm/${file}`,
      print: (text) => console.log('[reVC]', text),
      printErr: (text) => {
        console.error('[reVC]', text);
        if (/abort|assert|fatal/i.test(text)) {
          showGameError(`[reVC] ${text}`);
        }
      },
      onAbort: (what) => {
        showGameError(`WASM Aborted: ${what}`);
      },
      preRun: [
        (mod) => {
          const FS = mod.FS;
          ensureDir(FS, '/vc');
          ensureDir(FS, '/vc/userfiles');

          for (const [file, data] of cachedBuffers.entries()) {
            const targetDir = file.category === 'userfiles' ? '/vc/userfiles' : '/vc';
            const fullTarget = `${targetDir}/${file.path}`;
            const parentDir = fullTarget.slice(0, fullTarget.lastIndexOf('/'));
            ensureDir(FS, parentDir);
            FS.writeFile(fullTarget, data);
            cachedBuffers.delete(file);
          }

          FS.chdir('/vc');
        },
      ],
      onRuntimeInitialized() {
        globalThis.__revc = this;
        console.log('reVC runtime initialized');
        canvasEl.focus();
      },
    };

    createReVC(config).catch((err) => {
      showGameError(`createReVC failed: ${err?.message || err}`);
    });
  } catch (err) {
    console.error(err);
    setLoadingVisible(false);
    launcherEl.hidden = false;
    gameContainerEl.hidden = true;
    launchBtn.disabled = false;
    launchBtnLabelEl.textContent = 'Launch Game';
    log(`Launch error: ${err.message}`);
  }
});

init();
