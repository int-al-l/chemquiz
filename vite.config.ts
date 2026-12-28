import {readdirSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {brotliCompressSync, constants, gzipSync} from 'node:zlib';
import react from '@vitejs/plugin-react';
import {defineConfig} from 'vite';
import type {Plugin} from 'vite';

/** Scripts and styles lie next to their packed copies, which the server sends to browsers: a third of the size on a phone. */
const packed = (dir: string): Plugin => ({name: 'packed', apply: 'build', closeBundle() {
  for (const name of readdirSync(dir, {recursive: true, encoding: 'utf8'})) {
    const file = join(dir, name);
    if (!/\.(js|css|html|svg|md|txt|json)$/.test(name) || statSync(file).size < 1400) continue;
    const data = readFileSync(file);
    writeFileSync(file + '.gz', gzipSync(data, {level: 9}));
    // The best quality takes minutes on the drawing editor.
    writeFileSync(file + '.br', brotliCompressSync(data, {params: {[constants.BROTLI_PARAM_QUALITY]: data.length > 4_000_000 ? 5 : 11}}));
  }
}});

const api = 'http://localhost:3000';
export default defineConfig({
  root: 'client',
  resolve: {alias: {events: 'events/events.js'}},
  plugins: [react(), packed(resolve('dist'))],
  // Phones that no longer get updates: with a newer target the styles use (width <= 639px), and there no page has its layout.
  build: {target: ['chrome99', 'edge99', 'firefox100', 'safari15.4'], rolldownOptions: {input: [resolve('client/index.html'), resolve('client/sketch.html')]}, outDir: '../dist', emptyOutDir: true},
  server: {proxy: {'/api': api, '/auth': api, '/register': api, '/privacy-policy': api, '/img': api, '/uploads': api, '/ws': {target: api, ws: true}}},
});
