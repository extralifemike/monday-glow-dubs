import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [
    react(),
    // Puts the list of updates next to the app, so an open copy can see there's a newer one.
    { name: 'updates-file', apply: 'build', generateBundle() { this.emitFile({ type: 'asset', fileName: 'updates.json', source: readFileSync('src/updates.json', 'utf8') }); } },
  ],
  base: './',
});
