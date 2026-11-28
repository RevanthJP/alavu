// Server-only. A key counts as set only if it is a real value: empty or the .env.example placeholder
// ("your-...-here") means "no key", so the app falls back to browser speech instead of failing.
export function realKey(v: string | undefined): string | undefined {
  const k = v?.trim();
  return k && !/^your-.*-here$/i.test(k) ? k : undefined;
}
