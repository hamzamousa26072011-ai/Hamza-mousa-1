// Minimal type for the Workers runtime context, so `tsc --noEmit` does not need @cloudflare/workers-types.
interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}
