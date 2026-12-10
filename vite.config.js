import { defineConfig } from 'vite';
import { resolve } from 'path';
import fs from 'fs';

function copyStaticAssetsPlugin() {
  return {
    name: 'copy-static-assets',
    closeBundle() {
      const items = ['_runtime', 'store.js', 'diagram.js', 'canvas-editor.js', 'canvas-editor.css', 'note-editor.css', 'fonts', 'libraries', 'canvas.json', 'responsive.css', 'app-icon.svg'];
      for (const item of items) {
        const src = resolve(__dirname, item);
        const dest = resolve(__dirname, 'dist', item);
        if (fs.existsSync(src)) {
          fs.cpSync(src, dest, { recursive: true });
        }
      }
    },
  };
}

export default defineConfig({
  base: './',
  clearScreen: false,
  server: {
    port: 5173,
    strictPort: true,
  },
  plugins: [copyStaticAssetsPlugin()],
  envPrefix: ['VITE_', 'TAURI_'],
  build: {
    target: process.env.TAURI_ENV_PLATFORM === 'windows' ? 'chrome105' : 'safari13',
    minify: !process.env.TAURI_ENV_DEBUG ? 'esbuild' : false,
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
    rollupOptions: {
      input: {
        index: resolve(__dirname, 'index.html'),
        main: resolve(__dirname, 'Main.dc.html'),
        task: resolve(__dirname, 'Task.dc.html'),
        doubts: resolve(__dirname, 'Doubts.dc.html'),
        notes: resolve(__dirname, 'Notes.dc.html'),
        day: resolve(__dirname, 'Day.dc.html'),
        canvas: resolve(__dirname, 'Canvas.dc.html'),
        settings: resolve(__dirname, 'Settings.dc.html'),
        assistant: resolve(__dirname, 'Assistant.dc.html'),
      },
    },
  },
});
