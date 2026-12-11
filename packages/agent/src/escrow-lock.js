/**
 * Horizon 3: Keyed serial async mutex — escrow operations per deviceHash execute
 * strictly one at a time, in call order. Prevents concurrent diversions on the
 * same escrow from interleaving and corrupting state.
 */
export class EscrowLock {
  constructor() {
    this.locks = new Map(); // deviceHash -> Promise<unknown>
  }

  /**
   * Run a task exclusively for the given deviceHash.
   * If another task for the same deviceHash is already pending or running,
   * this task waits until it completes before executing.
   * Returns the result of the task function.
   */
  async run(deviceHash, task) {
    let promise = this.locks.get(deviceHash);

    if (!promise) {
      promise = task().then(
        (result) => {
          // cleanup on success
          this.locks.delete(deviceHash);
          return result;
        },
        (error) => {
          // cleanup on error
          this.locks.delete(deviceHash);
          throw error;
        },
      );
      this.locks.set(deviceHash, promise);
    }

    return promise.then(
      (resolved) => resolved,
      (rejected) => {
        // If the previous promise rejected, retry from the start
        this.locks.delete(deviceHash);
        return task();
      },
    );
  }
}

// Export a singleton so the server can share the same lock instance
export const escrowLock = new EscrowLock();