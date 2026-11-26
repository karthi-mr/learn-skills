// globals.d.ts — globals injected by third-party scripts and the bundler.
export {};

declare global {
  interface Window {
    analytics?: {
      track(event: string, props?: Record<string, unknown>): void;
    };
  }

  /** Replaced at build time by the bundler's `define` option. */
  const __APP_VERSION__: string;
}
