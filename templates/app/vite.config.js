import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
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
