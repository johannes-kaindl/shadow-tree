// vendored from code-kit@0.105.0, src/ts/pure/debounce.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Origin: new in code-kit (Welle 38, divergence run 2026-11-25, task "Entprellter Zeitgeber"). Thirteen plugins wrote the same
// `clearTimeout(field); field = setTimeout(…)` pair by hand; the best copy is ghostline `src/core/settings-input.ts:14` (`createDebouncer` over an
// injected clock, `flush` runs only what is pending), its twin shadow-tree `src/core/debounce.ts:5` (`flush` always ran; no caller relied on it).
// The keyed form follows filename-sanitizer `src/core/queue.ts:4` (`createQuietQueue`, quiet time per path, `dispose`) and vault-rag
// `src/main.ts:1847` (`scheduleEmbed`, one timer per path in a Map).
//
// CONTRACT
// - `schedule(...args)` (re)starts the quiet time; when `ms` pass without another `schedule`, `fn` runs ONCE with the arguments of the LAST call.
// - `flush()` runs a pending call now and returns what `fn` returned; with nothing pending it does nothing and returns `undefined`. This is
//   the call for unload and close (settings tab `hide`, view `onClose`, plugin `onunload`): without it the last change of a session is lost.
// - `cancel()` drops a pending call. `dispose()` drops it and ignores every later `schedule`, for event sources that still fire after unload.
// - `pending` says whether a call waits.
// - The pending state is cleared BEFORE `fn` runs, so a `schedule` from inside `fn` starts a fresh round, and a throwing `fn` leaves the
//   debouncer usable. A throw from a timer run goes to the host like any timer callback; a throw from `flush` goes to its caller.
// - An async `fn` is not awaited: its promise is returned by `flush` (so `onunload` can await the save), a timer run ignores it. A second run
//   can therefore start while the first one still runs. A caller that must not overlap wraps `fn` in `runExclusive` (`pure/run-exclusive`).
//   A rejected promise of a timer run is the caller's to catch, as with a hand-written `void save()`.
// - The arguments are released after the run, so a debounced call holds no reference to an old document.
//
// WHY NOT OBSIDIAN'S `debounce` (diachronic, kuro-gamification use it): it is not reachable from a pure core (imports `obsidian`), it cannot
// be driven by fake timers without the module mock, `run()` (its flush) exists only since API 1.4.4, it has no keyed form, and with
// `resetTimer = false` it throttles instead (the first call's timer stays) — none of the carriers wants that.
//
// TIMERS ARE INJECTED: the pure layer may not reach for a global timer, and Obsidian asks for `window.setTimeout` (`activeWindow` in a
// pop-out) where vendored code is linted. `window`, obsidian-kit's `ClockPort` and a fake in a test all fit `DebounceTimers` structurally.
// The handle type is a parameter because Node returns an object, not a number (filename-sanitizer's port types it `unknown`).

/** Timer port. Same shape as `TimeoutTimers` (`pure/timeout`), generic in the handle. */
export interface DebounceTimers<H = number> {
  setTimeout(fn: () => void, ms: number): H;
  clearTimeout(id: H): void;
}

/** A debounced action. See the module header for the contract. */
export interface Debounced<A extends unknown[], R> {
  schedule(...args: A): void;
  flush(): R | undefined;
  cancel(): void;
  dispose(): void;
  readonly pending: boolean;
}

/** Runs `fn` once after `ms` of quiet, with the arguments of the last `schedule`. */
export function debounced<A extends unknown[], R, H = number>(
  fn: (...args: A) => R,
  ms: number,
  timers: DebounceTimers<H>,
): Debounced<A, R> {
  let timer: { id: H; args: A } | null = null;
  let disposed = false;
  const take = (): A | null => {
    if (timer === null) return null;
    timers.clearTimeout(timer.id);
    const { args } = timer;
    timer = null;
    return args;
  };
  return {
    schedule(...args: A): void {
      if (disposed) return;
      take();
      const id = timers.setTimeout(() => {
        const due = timer;
        if (due === null || due.id !== id) return;
        timer = null;
        fn(...due.args);
      }, ms);
      timer = { id, args };
    },
    flush(): R | undefined {
      const args = take();
      return args === null ? undefined : fn(...args);
    },
    cancel(): void {
      take();
    },
    dispose(): void {
      disposed = true;
      take();
    },
    get pending(): boolean {
      return timer !== null;
    },
  };
}

/** A debounced action with one quiet time per key. See the module header for the contract. */
export interface DebouncedByKey<K, A extends unknown[]> {
  schedule(key: K, ...args: A): void;
  /** Runs the pending call of `key` now; without a key, every pending call in scheduling order. */
  flush(key?: K): void;
  /** Drops the pending call of `key`; without a key, every pending call. */
  cancel(key?: K): void;
  dispose(): void;
  isPending(key: K): boolean;
  /** Number of keys with a pending call. */
  readonly size: number;
}

/** Like `debounced`, but each key waits on its own: a burst on one path does not delay another. `fn` gets the key first. */
export function debouncedByKey<K, A extends unknown[], R, H = number>(
  fn: (key: K, ...args: A) => R,
  ms: number,
  timers: DebounceTimers<H>,
): DebouncedByKey<K, A> {
  const waiting = new Map<K, { id: H; args: A }>();
  let disposed = false;
  const take = (key: K): A | null => {
    const t = waiting.get(key);
    if (t === undefined) return null;
    timers.clearTimeout(t.id);
    waiting.delete(key);
    return t.args;
  };
  const run = (key: K): void => {
    const args = take(key);
    if (args !== null) fn(key, ...args);
  };
  return {
    schedule(key: K, ...args: A): void {
      if (disposed) return;
      take(key);
      const id = timers.setTimeout(() => {
        const due = waiting.get(key);
        if (due === undefined || due.id !== id) return;
        waiting.delete(key);
        fn(key, ...due.args);
      }, ms);
      waiting.set(key, { id, args });
    },
    flush(key?: K): void {
      if (key !== undefined) { run(key); return; }
      for (const k of [...waiting.keys()]) run(k);
    },
    cancel(key?: K): void {
      if (key !== undefined) { take(key); return; }
      for (const k of [...waiting.keys()]) take(k);
    },
    dispose(): void {
      disposed = true;
      for (const k of [...waiting.keys()]) take(k);
    },
    isPending(key: K): boolean {
      return waiting.has(key);
    },
    get size(): number {
      return waiting.size;
    },
  };
}
