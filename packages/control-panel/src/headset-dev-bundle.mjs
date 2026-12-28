// An optional client-side Vite fast path, using the esbuild Vite already installed. No app output is written.
// A bundle represents one watched revision of the linked SDK, not a pinned or third-party copy.
import { watch } from 'node:fs';
import path from 'node:path';

const slash = file => file.replaceAll('\\', '/');
const prefix = '\0xrb-headset-sdk/';
const javascript = /\.[cm]?[jt]sx?$/i;

export function headsetDevBundle({ sources, root, esbuild, resolveExternal, installed }) {
  const sourceNames = new Map([...new Set(sources)].filter(file => /\.[jt]sx?$/.test(file)).map((file, i) => [file, `entry-${i}`]));
  const directory = path.resolve(root, '.xrb-virtual-output'); // write:false; only used to name esbuild's result
  const sourceRoot = slash(root) + '/';
  let server, watcher, revision = 0, announced = 0, pending, change, disabled = false, closed = false;
  const revisions = new Map();
  let committed;

  function compile() {
    if (!server || disabled || closed || (committed && committed.version === revision)) return Promise.resolve(committed);
    if (pending) return pending.then(() => committed?.version === revision ? committed : compile());
    const version = revision;
    pending = (async () => {
      let files;
      try {
        const built = await esbuild.build({
          absWorkingDir: root, outdir: directory, entryPoints: [...sourceNames].map(([infile, out]) => ({ in: infile, out })),
          chunkNames: 'chunks/[name]-[hash]', bundle: true, splitting: true, write: false, metafile: true,
          format: 'esm', platform: 'browser', target: 'es2022', jsx: 'automatic', packages: 'external', keepNames: true, logLevel: 'silent',
        });
        // Do not change the meaning of CSS, asset imports, or sources outside this single owned package.
        if (Object.keys(built.metafile.inputs).some(file => !slash(path.resolve(root, file)).startsWith(sourceRoot)) ||
            built.outputFiles.some(file => !file.path.endsWith('.js'))) throw new Error('SDK graph requires Vite transforms');
        files = new Map(built.outputFiles.map(file => [slash(path.relative(directory, file.path)), file.text]));
        if ([...sourceNames.values()].some(name => !files.has(`${name}.js`))) throw new Error('Incomplete SDK bundle');
      } catch {
        // Keep normal live Vite and its own diagnostics if the optimization is not applicable.
      }
      if (closed || disabled || version !== revision) return;
      committed = { version, files };
      if (files) revisions.set(version, files);
      while (revisions.size > 2) revisions.delete(revisions.keys().next().value);
    })().finally(() => { pending = undefined; });
    return pending.then(() => committed?.version === revision ? committed : compile());
  }

  function refresh() {
    if (closed || !server) return;
    clearTimeout(change);
    change = setTimeout(() => {
      const version = revision;
      void compile().then(() => {
        if (closed || version !== revision || announced === version) return;
        announced = version;
        server.moduleGraph.invalidateAll();
        server.ws.send({ type: 'full-reload', path: '*' });
      });
    }, 75);
  }

  function stop() {
    closed = true; clearTimeout(change); watcher?.close(); revisions.clear();
  }
  function fileOf(id) {
    const parts = /^(\d+)\/(.+\.js)$/.exec(id.slice(prefix.length));
    return parts ? revisions.get(Number(parts[1]))?.get(parts[2]) : undefined;
  }

  return {
    async entry(file, scan) {
      if (scan || disabled || !server) return;
      const name = sourceNames.get(file);
      if (!name) {
        // A consumer importing internals must use the original graph, not two copies of SDK state.
        if (file.startsWith(sourceRoot) && javascript.test(file)) { disabled = true; revision++; refresh(); }
        return;
      }
      const result = await compile();
      if (result?.files && !disabled) return `${prefix}${result.version}/${name}.js`;
    },
    plugin: {
      name: 'xrb-headset-dev-sdk', apply: 'serve', enforce: 'pre',
      configureServer(value) {
        if (value.config.server.watch === null || !sourceNames.size) { disabled = true; return; }
        server = value;
        try {
          watcher = watch(root, { recursive: true, persistent: false }, (event, file) => {
            if (event === 'change' && file && !javascript.test(file)) return;
            revision++; refresh();
          });
          watcher.on('error', () => { disabled = true; revision++; watcher?.close(); refresh(); });
        } catch { disabled = true; return; }
        // Let Vite's optimizer and the headset preparation run at the same time.
        void compile();
        value.httpServer?.once('close', stop);
      },
      closeBundle: stop,
      async resolveId(id, importer) {
        if (id.startsWith(prefix)) return id;
        if (!importer?.startsWith(prefix)) return;
        if (id.startsWith('.')) {
          const relative = prefix + path.posix.join(path.posix.dirname(importer.slice(prefix.length)), id);
          if (fileOf(relative) !== undefined) return relative;
          throw new Error('Obsolete Headset SDK bundle');
        }
        return await this.resolve(id, resolveExternal, { skipSelf: true }) ?? (installed ? this.resolve(id, installed, { skipSelf: true }) : undefined);
      },
      load(id) { if (id.startsWith(prefix)) return fileOf(id); },
    },
  };
}
