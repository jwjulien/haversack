import { describe, expect, it } from 'vitest';
import { resolvePocketBaseUrl } from './pocketbase';

describe('resolvePocketBaseUrl', () => {
  it('uses explicit VITE_PB_URL and trims trailing slashes', () => {
    expect(resolvePocketBaseUrl('https://haversack.example.com///', 'http://localhost:5173')).toBe(
      'https://haversack.example.com',
    );
  });

  it('falls back to browser origin when VITE_PB_URL is unset or blank', () => {
    expect(resolvePocketBaseUrl(undefined, 'https://haversack.example.com')).toBe(
      'https://haversack.example.com',
    );
    expect(resolvePocketBaseUrl('   ', 'http://localhost:5173')).toBe('http://localhost:5173');
  });

  it('falls back to local PocketBase default when neither env nor origin is available', () => {
    expect(resolvePocketBaseUrl(undefined, undefined)).toBe('http://127.0.0.1:8090');
  });
});
