import fs from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { appAssets } from '@app/runtime/vite';

const appIcon = { name: 'app-icon', generateBundle() { if (fs.existsSync('icon.png')) this.emitFile({ type: 'asset', fileName: 'icon.png', source: fs.readFileSync('icon.png') }); } };

// The test app reads its Voice Assistant and UI Kit settings the way UI Kit does, from the compiled app metadata.
const { componentLibraries, componentSettings } = JSON.parse(fs.readFileSync('app.json', 'utf8'));
export default defineConfig({
  plugins: [react(), appIcon, appAssets()],
  define: { 'import.meta.env.VITE_APP_COMPONENTS': JSON.stringify({ componentLibraries, componentSettings }) },
  base: './', resolve: { dedupe: ['@app/runtime', 'three', 'react', 'react-dom', '@react-three/fiber'] },
  // The commands model runs in a module worker; its runtime is fetched and checked when the model loads, so no npm package carries it.
  worker: { format: 'es' },
  build: { target: 'es2022' },
});
