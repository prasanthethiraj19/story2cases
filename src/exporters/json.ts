import type { GenerationResult } from '../types.js';

export function toJson(result: GenerationResult): string {
  return JSON.stringify(result, null, 2);
}
