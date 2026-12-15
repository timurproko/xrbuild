import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { appAssets } from '@app/runtime/vite';

export default defineConfig({
  base: './',
  // appAssets(): the app's assets/ folder (models, textures, HDRIs, sounds, fonts), served by the dev server and
  // shipped as dist/assets/; load files with assetUrl('models/x.glb') from '@app/runtime'.
  plugins: [react(), appAssets()],
  resolve: { dedupe: ['@app/runtime', 'three', 'react', 'react-dom', '@react-three/fiber'] },
  build: {
    target: 'es2022',
    rollupOptions: {
      input: { main: 'index.html', icon: 'src/icon.js' },
      preserveEntrySignatures: 'exports-only',
      output: { entryFileNames: (chunk) => chunk.name === 'icon' ? 'icon.js' : 'assets/[name]-[hash].js' },
    },
  },
});
