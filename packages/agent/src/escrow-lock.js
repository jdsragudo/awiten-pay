/**
 * Keyed serial async mutex — escrow operations per deviceHash execute
 * strictly one at a time, in FIFO call order. Concurrent diversions or
 * settlements on the same escrow are serialized so state cannot interleave.
 *
 * Task queue pattern:
 *   - Waiters chain via `prev.catch(() => {}).then(...)` so a rejected task
 *     propagates its error to its own caller without poisoning or blocking
 *     subsequent waiters.
 *   - Cleanup in `finally` deletes the map entry ONLY if this waiter is still
 *     the tail for its key, preventing a completed task from clearing an active
 *     waiter chain.
 */
export class EscrowLock {
  constructor() {
    this.tails = new Map();
  }

  /**
   * Run a task exclusively for the given normalized deviceHash.
   */
  async run(deviceHash, task) {
    const key = String(deviceHash || 'default').trim().toLowerCase();
    const prev = this.tails.get(key);

    const current = prev
      ? prev.catch(() => {}).then(() => task())
      : Promise.resolve().then(() => task());

    this.tails.set(key, current);

    try {
      return await current;
    } finally {
      if (this.tails.get(key) === current) {
        this.tails.delete(key);
      }
    }
  }
}

export const escrowLock = new EscrowLock();
