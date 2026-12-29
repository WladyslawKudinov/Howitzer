/** Work in progress: one run for each lane and each scenario. */
export class Runs {
  readonly #running = new Map<string, AbortController>();
  readonly #problems = new Map<string, string>();

  /**
   * Starts the job and returns without waiting. False when this place is busy. The job returns a problem or null.
   * "after" runs once the place is free again, unless there was a problem or a stop.
   */
  start(key: string, job: (signal: AbortSignal) => Promise<string | null>, after?: () => void): boolean {
    if (this.#running.has(key)) return false;
    const run = new AbortController();
    this.#running.set(key, run);
    this.#problems.delete(key);
    void job(run.signal)
      .catch((error: unknown) => {
        console.error(error);
        return error instanceof Error ? error.message : String(error);
      })
      .then((problem) => {
        // After a stop the place may already belong to another run.
        if (this.#running.get(key) !== run) return;
        this.#running.delete(key);
        if (problem) this.#problems.set(key, problem);
        else after?.();
      });
    return true;
  }

  stop(key: string): void {
    const run = this.#running.get(key);
    this.#running.delete(key);
    run?.abort();
  }

  /** For when the user has found another way. */
  forgetProblem(key: string): void {
    this.#problems.delete(key);
  }

  state(): { running: string[]; problems: Record<string, string> } {
    return { running: [...this.#running.keys()], problems: Object.fromEntries(this.#problems) };
  }
}
