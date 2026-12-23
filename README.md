# GTA-Online

WebAssembly (reVC) browser launcher for **GTA: Vice City** with a synthwave/Art Deco UI, IndexedDB asset caching, system readiness checks (`WASM Engine`, `Asset Manifest`, `SharedArrayBuffer`, `WebGL 2`), dynamic asset breakdown, and an animated loading screen.

> **Note:** Proprietary game assets (`game_files/`, installer archives, and executables) and the local Emscripten build tree (`build_wasm/`) are intentionally excluded via `.gitignore`. Supply your own legally obtained copy of GTA: Vice City to run the launcher.

## Project Structure

```text
.
├── web/                       # Launcher UI, Node server, manifest generator, and compiled reVC WASM
│   ├── index.html
│   ├── styles.css
│   ├── app.js
│   ├── server.mjs
│   ├── generate-manifest.mjs
│   ├── assets-manifest.json
│   └── wasm/
│       ├── reVC.js
│       └── reVC.wasm
└── game_files/                # (Not committed) Your local copy
    └── App_Executables/
```

## Quick Start

1. Place your GTA: Vice City installation files inside `game_files/App_Executables/` (and optionally savegames/config inside `GTA Vice City User Files/`).
2. Generate the asset manifest for your local files:
   ```bash
   cd web
   npm run manifest
   ```
3. Start the server (zero npm dependencies):
   ```bash
   npm start
   ```
4. Open <http://127.0.0.1:8080> in Chrome, Edge, or Firefox and click **Launch Game**.

## Server Requirements

- Node.js (zero external packages)
- Required headers (already set by `web/server.mjs`):
  - `Cross-Origin-Opener-Policy: same-origin`
  - `Cross-Origin-Embedder-Policy: require-corp`
  - `Cross-Origin-Resource-Policy: same-origin`
- For remote deployments, put HTTPS in front of `server.mjs` (browsers require a secure context for `SharedArrayBuffer`).
