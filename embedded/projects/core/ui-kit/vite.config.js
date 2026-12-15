import fs from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { appAssets } from '@app/runtime/vite';

// The app icon (icon.png, set in the panel's icon menu) ships as dist/icon.png for the web manifest; one copy.
// Without one (the panel's default icon) there is nothing to ship.
const appIcon = { name: 'app-icon', generateBundle() { if (fs.existsSync('icon.png')) this.emitFile({ type: 'asset', fileName: 'icon.png', source: fs.readFileSync('icon.png') }); } };

// base './': the build is served from https://app.local/ by app-host (and later from a package).
// Settings chosen in the panel's Settings tab reach the running app through the same compiled metadata as Launcher.
const { componentLibraries, componentSettings } = JSON.parse(fs.readFileSync('app.json', 'utf8'));
export default defineConfig({
  // appAssets(): the app's assets/ folder, served by the dev server and shipped as dist/assets/ (assetUrl in the app).
  plugins: [react(), appIcon, appAssets()],
  define: { 'import.meta.env.VITE_APP_COMPONENTS': JSON.stringify({ componentLibraries, componentSettings }) },
  base: './', resolve: { dedupe: ['@app/runtime', 'three', 'react', 'react-dom', '@react-three/fiber'] },
  build: {
    target: 'es2022',
    rollupOptions: {
      // The 3D icon is a second entry, emitted as dist/icon.js with its export kept, so a launcher can import it.
      input: { main: 'index.html', icon: 'src/icon.ts' },
      preserveEntrySignatures: 'exports-only',
      output: { entryFileNames: (chunk) => (chunk.name === 'icon' ? 'icon.js' : 'assets/[name]-[hash].js') },
    },
  },
});
