import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DEFAULT_STATE_FILE_PATH = path.resolve(
  __dirname,
  '../.runtime-state.json'
);

/** Maximum number of signed webhook event IDs retained in persisted state. */
export const MAX_WEBHOOK_IDS = 1000;

function resolveStoreOptions(options = {}) {
  const enabled =
    options.persistState !== false && options.enabled !== false;
  const filePath = options.filePath || options.stateFilePath || DEFAULT_STATE_FILE_PATH;
  return { enabled, filePath };
}

/**
 * Load persisted runtime state from disk, merging cleanly over defaultFactory().
 * Safely hydrates legacy .runtime-state.json files that lack processedWebhookIds
 * or killSwitch fields.
 */
export function loadPersistedState(defaultFactory, options = {}) {
  const baseState =
    typeof defaultFactory === 'function' ? defaultFactory() : { ...defaultFactory };
  const baseWebhookIds = Array.isArray(baseState.processedWebhookIds)
    ? baseState.processedWebhookIds.slice(-MAX_WEBHOOK_IDS)
    : [];
  const hydratedBase = {
    ...baseState,
    killSwitch: Boolean(baseState.killSwitch),
    processedWebhookIds: baseWebhookIds,
  };

  const { enabled, filePath } = resolveStoreOptions(options);

  if (!enabled || !filePath || !fs.existsSync(filePath)) {
    return hydratedBase;
  }

  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw || !raw.trim()) {
      return hydratedBase;
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return hydratedBase;
    }

    const hydratedWebhookIds = Array.isArray(parsed.processedWebhookIds)
      ? parsed.processedWebhookIds
          .filter((id) => typeof id === 'string' && id.trim().length > 0)
          .slice(-MAX_WEBHOOK_IDS)
      : hydratedBase.processedWebhookIds;

    return {
      ...hydratedBase,
      ...parsed,
      killSwitch: Boolean(parsed.killSwitch ?? hydratedBase.killSwitch),
      processedWebhookIds: hydratedWebhookIds,
      treasuryPolicy: {
        ...(hydratedBase.treasuryPolicy || {}),
        ...(parsed.treasuryPolicy && typeof parsed.treasuryPolicy === 'object'
          ? parsed.treasuryPolicy
          : {}),
      },
    };
  } catch {
    return hydratedBase;
  }
}

/**
 * Check whether a signed webhook event ID has already been processed.
 * Pure read-only check — does not mutate state so failed deliveries can retry.
 */
export function isWebhookIdProcessed(state, id) {
  if (!state || typeof state !== 'object' || !id) {
    return false;
  }
  const normalizedId = String(id).trim();
  if (!normalizedId) {
    return false;
  }
  if (!Array.isArray(state.processedWebhookIds)) {
    state.processedWebhookIds = [];
    return false;
  }
  return state.processedWebhookIds.includes(normalizedId);
}

/**
 * Record a signed webhook event ID as processed, capping the retained list
 * at MAX_WEBHOOK_IDS (1000) and evicting the oldest entries first.
 */
export function markWebhookIdProcessed(state, id) {
  if (!state || typeof state !== 'object' || !id) {
    return false;
  }
  const normalizedId = String(id).trim();
  if (!normalizedId) {
    return false;
  }
  if (!Array.isArray(state.processedWebhookIds)) {
    state.processedWebhookIds = [];
  }
  if (!state.processedWebhookIds.includes(normalizedId)) {
    state.processedWebhookIds.push(normalizedId);
    while (state.processedWebhookIds.length > MAX_WEBHOOK_IDS) {
      state.processedWebhookIds.shift();
    }
  }
  return true;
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
