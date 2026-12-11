/**
 * Horizon 3: Keyed serial async mutex — escrow operations per deviceHash execute
 * strictly one at a time, in call order. Concurrent diversions on the same escrow
 * are serialized so state cannot interleave and corrupt.
 *
 * Task queue pattern:
 *   - Each waiter chains via `prev.catch(() => {}).then(...)` so a rejected
 *     task propagates its error to its own caller without poisoning or blocking
 *     subsequent waiters.
 *   - Cleanup in `finally` runs ONLY if this waiter is still the tail for its key,
 *     preventing a fast-retry from deleting a slot a sibling is still waiting on.
 */
export class EscrowLock {
  constructor() {
    this.tails = new Map(); // deviceHash -> current waiter promise
  }

  /**
   * Run a task exclusively for the given deviceHash.
   * If another task for the same deviceHash is already pending or running,
   * this task waits until it completes before executing.
   * Returns the result of the task function.
   *
   * Error propagation: a rejected task only affects its own caller via .catch();
 * subsequent waiters for the same key are unaffected because the map entry
 * is only cleared when the original tail completes.
 */
  async run(deviceHash, task) {
    const key = normalizeDeviceHash(deviceHash);
    let prev = this.tails.get(key);

    // Start new chain: if no prior waiter, this is the first; otherwise chain after it
    const current = prev
      ? prev.catch(() => {}).then(() => task())
      : task();

    this.tails.set(key, current);

    try {
      const result = await current;
      // Cleanup ONLY if this waiter is still the tail for this key
      if (this.tails.get(key) === current) this.tails.delete(key);
      return result;
    } catch (error) {
      // Propagate error to caller without poisoning the queue
      // Cleanup ONLY if this waiter is still the tail for this key
      if (this.tails.get(key) === current) this.tails.delete(key);
      throw error;
    }
  }
}

// Export a singleton so the server can share the same lock instance
export const escrowLock = new EscrowLock();