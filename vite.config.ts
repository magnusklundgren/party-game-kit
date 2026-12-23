import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // Guests bring old phones, so don't assume a recent browser.
  build: { target: ['es2020', 'safari14', 'chrome87', 'firefox78'] },
  test: { include: ['tests/**/*.test.{ts,tsx}', 'games/**/*.test.{ts,tsx}'] },
});
