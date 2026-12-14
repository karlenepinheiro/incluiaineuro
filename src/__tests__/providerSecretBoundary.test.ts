import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
const read = (path: string) => readFileSync(path, 'utf8');
describe('provider secret boundary', () => {
  it('does not inject provider secrets into Vite', () => {
    const config = read('vite.config.ts');
    expect(config).not.toMatch(/loadEnv|VITE_GEMINI_API_KEY|VITE_OPENAI_API_KEY|process\.env\.API_KEY|process\.env\.GEMINI_API_KEY/);
    expect(config).toContain('envPrefix: [');
  });
  it('uses only server-side Gemini credentials', () => {
    expect(read('api/generate-image.ts')).toContain('process.env.GEMINI_API_KEY');
    expect(read('api/generate-image.ts')).not.toContain('VITE_GEMINI_API_KEY');
  });
  for (const path of ['api/generate-image.ts', 'api/openai-generate-activity-image.ts']) {
    it('authenticates before provider requests: ' + path, () => {
      const source = read(path);
      expect(source).toContain('authClient.auth.getUser(token)');
      expect(source).toContain('Content-Type, Authorization');
    });
  }
});
