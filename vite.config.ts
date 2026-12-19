import react from '@vitejs/plugin-react';
import {defineConfig} from 'vite';

const api = 'http://localhost:3000';
export default defineConfig({
  root: 'client',
  plugins: [react()],
  build: {outDir: '../dist', emptyOutDir: true},
  server: {proxy: {'/api': api, '/auth': api, '/register': api, '/privacy-policy': api, '/img': api, '/uploads': api, '/ws': {target: api, ws: true}}},
});
