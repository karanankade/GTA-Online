# GTA: Vice City — WebAssembly (reVC) Launcher

## Running the Server

```bash
cd /home/cybher-hunter/Desktop/GTA/web
npm start
```

Then open <http://127.0.0.1:8080> in a modern browser (Chrome, Edge, or Firefox) and click **Launch Game**.

## Endpoints

- `GET /api/status` — Engine, manifest, and server readiness
- `GET /assets-manifest.json` — Indexed game and user save files
- `GET /wasm/reVC.js` & `GET /wasm/reVC.wasm` — Compiled WebAssembly engine
- `GET /game/*` — Case-insensitive game asset serving with HTTP `Range` (`206 Partial Content`)
- `GET /userfiles/*` — Case-insensitive user save/config serving
