export interface Fake {
  claude: { use(name: string): Promise<never> };
  log: { sets: number; updates: number; samples: { input: unknown; images: number }[]; saved: { filename: string; data: unknown }[]; biggest: number; fail: string | null };
  store: Map<string, { data(): Record<string, unknown> }>;
  files: Map<string, Blob>;
  db: never;
}
export function makeFakeClaude(options?: object): Fake;
