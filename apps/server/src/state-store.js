import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DEFAULT_STATE_FILE_PATH = path.resolve(
  __dirname,
  '../.runtime-state.json'
);

function resolveStoreOptions(options = {}) {
  const enabled =
    options.persistState !== false && options.enabled !== false;
  const filePath = options.filePath || options.stateFilePath || DEFAULT_STATE_FILE_PATH;
  return { enabled, filePath };
}

/**
 * Load persisted runtime state from disk, merging cleanly over defaultFactory().
 * Falls back to defaultFactory() if persistence is disabled, file is missing, or JSON is invalid.
 */
export function loadPersistedState(defaultFactory, options = {}) {
  const baseState =
    typeof defaultFactory === 'function' ? defaultFactory() : { ...defaultFactory };
  const { enabled, filePath } = resolveStoreOptions(options);

  if (!enabled || !filePath || !fs.existsSync(filePath)) {
    return baseState;
  }

  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw || !raw.trim()) {
      return baseState;
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return baseState;
    }
    return {
      ...baseState,
      ...parsed,
      treasuryPolicy: {
        ...(baseState.treasuryPolicy || {}),
        ...(parsed.treasuryPolicy && typeof parsed.treasuryPolicy === 'object'
          ? parsed.treasuryPolicy
          : {}),
      },
    };
  } catch {
    return baseState;
  }
}

/**
 * Atomically persist state to disk via temporary file + fs.renameSync.
 */
export function savePersistedState(state, options = {}) {
  const { enabled, filePath } = resolveStoreOptions(options);
  if (!enabled || !filePath) {
    return { ok: true, persisted: false, filePath };
  }

  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });

  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${Math.random()
    .toString(36)
    .slice(2, 8)}.tmp`;

  try {
    fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmpPath, filePath);
    return { ok: true, persisted: true, filePath };
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) {
        fs.unlinkSync(tmpPath);
      }
    } catch {
      // Ignore cleanup failure
    }
    throw err;
  }
}

/**
 * Reset persisted state back to defaultFactory() and atomically overwrite the state file.
 */
export function resetPersistedState(defaultFactory, options = {}) {
  const freshState =
    typeof defaultFactory === 'function' ? defaultFactory() : { ...defaultFactory };
  savePersistedState(freshState, options);
  return freshState;
}
