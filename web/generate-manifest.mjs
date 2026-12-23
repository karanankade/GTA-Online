import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const GAME_DIR = path.join(ROOT_DIR, 'game_files', 'App_Executables');
const USER_FILES_DIR = path.join(ROOT_DIR, 'GTA Vice City User Files');
const OUTPUT_PATH = path.join(__dirname, 'assets-manifest.json');

async function exists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function walk(dir, baseDir = dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await walk(fullPath, baseDir)));
    } else if (entry.isFile()) {
      const stat = await fs.stat(fullPath);
      const relPath = path.relative(baseDir, fullPath).split(path.sep).join('/');
      results.push({ relPath, size: stat.size });
    }
  }
  return results;
}

function classifyGameFile(relPath) {
  const lower = relPath.toLowerCase();
  if (lower.startsWith('audio/') || lower.startsWith('mp3/')) {
    return 'audio';
  }
  if (lower.startsWith('movies/')) {
    return 'movie';
  }
  return 'core';
}

async function main() {
  if (!(await exists(GAME_DIR))) {
    throw new Error(`Game directory not found: ${GAME_DIR}`);
  }

  const gameFiles = await walk(GAME_DIR);
  const files = [];
  const counts = { core: 0, audio: 0, movie: 0, userfiles: 0 };
  let totalBytes = 0;

  for (const item of gameFiles) {
    const category = classifyGameFile(item.relPath);
    counts[category]++;
    totalBytes += item.size;
    files.push({
      path: item.relPath,
      url: `/game/${item.relPath.split('/').map(encodeURIComponent).join('/')}`,
      size: item.size,
      category,
    });
  }

  if (await exists(USER_FILES_DIR)) {
    const userFiles = await walk(USER_FILES_DIR);
    for (const item of userFiles) {
      counts.userfiles++;
      totalBytes += item.size;
      files.push({
        path: item.relPath,
        url: `/userfiles/${item.relPath.split('/').map(encodeURIComponent).join('/')}`,
        size: item.size,
        category: 'userfiles',
      });
    }
  }

  files.sort((a, b) => a.path.localeCompare(b.path));

  const manifest = {
    generatedAt: new Date().toISOString(),
    totalFiles: files.length,
    totalBytes,
    counts,
    files,
  };

  await fs.writeFile(OUTPUT_PATH, JSON.stringify(manifest, null, 2));
  console.log(
    `Generated ${OUTPUT_PATH}: ${files.length} files (${(totalBytes / (1024 * 1024)).toFixed(1)} MB) — core: ${counts.core}, audio: ${counts.audio}, movie: ${counts.movie}, userfiles: ${counts.userfiles}`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
