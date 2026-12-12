/** Same noise lib/monitoring skips: browser extensions, aborted requests, a dropped connection. */
export function isNoise(message: string): boolean {
  if (/ResizeObserver loop|chrome-extension:|moz-extension:|AbortError/i.test(message)) return true;
  return /^(TypeError: )?(Failed to fetch|Load failed|NetworkError when attempting to fetch resource\.)$/.test(message);
}
