import {resolve} from 'node:path';
import react from '@vitejs/plugin-react';
import {defineConfig} from 'vite';

const api = 'http://localhost:3000';
export default defineConfig({
  root: 'client',
  resolve: {alias: {events: 'events/events.js'}},
  plugins: [react()],
  build: {rolldownOptions: {input: [resolve('client/index.html'), resolve('client/sketch.html')]}, outDir: '../dist', emptyOutDir: true},
  server: {proxy: {'/api': api, '/auth': api, '/register': api, '/privacy-policy': api, '/img': api, '/uploads': api, '/ws': {target: api, ws: true}}},
});
