import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { appAssets } from '@app/runtime/vite';

// base './': the build is served from https://app.local/ by app-host (and later from a package).
export default defineConfig({
  plugins: [react(), appAssets()],
  resolve: { dedupe: ['@app/runtime', 'three', 'react', 'react-dom', '@react-three/fiber'] }, base: './',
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
