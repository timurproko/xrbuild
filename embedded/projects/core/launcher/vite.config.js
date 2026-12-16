import fs from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { renderDependencyNotices } from '@app/runtime/vite';

const PUBLICATION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const PUBLICATION_SLUG = /^(?:|[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)$/;
function launcherPublicationIdentity() {
  const manifest = JSON.parse(fs.readFileSync('app.json', 'utf8'));
  if (!manifest.publication?.enabled) return { id: null, slug: null };
  const { id, slug } = manifest.publication;
  if (typeof id !== 'string' || !PUBLICATION_ID.test(id)) throw new Error('The launcher publication ID is invalid.');
  if (typeof slug !== 'string' || !PUBLICATION_SLUG.test(slug) || slug.includes('--')) throw new Error('The launcher publication slug is invalid.');
  return { id, slug };
}
const appIcon = { name: 'app-icon', generateBundle() {
  if (fs.existsSync('icon.png')) this.emitFile({ type: 'asset', fileName: 'icon.png', source: fs.readFileSync('icon.png') });
} };
export default defineConfig(() => {
  const publication = launcherPublicationIdentity();
  const { componentLibraries, componentSettings } = JSON.parse(fs.readFileSync('app.json', 'utf8'));
  return {
    base: './', plugins: [react(), appIcon, renderDependencyNotices()],
    // No sibling-project traversal, private workspace lookup or implicit deployment origin.
    define: {
      'import.meta.env.VITE_APP_COMPONENTS': JSON.stringify({ componentLibraries, componentSettings }),
      'import.meta.env.VITE_APP_LOCAL_PUBLICATIONS': JSON.stringify({}),
      'import.meta.env.VITE_APP_PUBLICATION_ID': JSON.stringify(publication.id),
      'import.meta.env.VITE_APP_PUBLICATION_SLUG': JSON.stringify(publication.slug),
    },
    resolve: { dedupe: ['@app/runtime', 'three', 'react', 'react-dom', '@react-three/fiber', 'lucide'] },
    build: { target: 'es2022', rollupOptions: {
      input: { main: 'index.html', icon: 'src/icon.js' }, preserveEntrySignatures: 'exports-only',
      output: { entryFileNames: (chunk) => chunk.name === 'icon' ? 'icon.js' : 'assets/[name]-[hash].js' },
    } },
  };
});
