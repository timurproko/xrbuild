// Real React/Fiber and SDK with a renderer spy; only browser/platform boundaries are substituted.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm';
import React from 'react';
import * as jsx from 'react/jsx-runtime';
import * as THREE from 'three';
import * as Fiber from '@react-three/fiber';
import * as bridge from '../src/index.ts';
import * as runtime from '@app/runtime';
import * as runtimeReact from '@app/runtime/react';
import * as sdk from '@xr-build/sdk';
import * as kit from '@xr-build/ui-kit';
import * as themeChoices from '@xr-build/ui-kit/theme-choices';
import * as controls from '@xr-build/ui-kit/react';
import '@xr-build/ui-kit/testing';
import { fixture, settle } from './fixture.ts';
const require = createRequire(import.meta.url);
const ts = require('typescript-5');
const core = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
// Consumers in separately installed embedded workspaces must use the renderer's React for hooks/act.
export { React as componentReact };

export async function componentApp(root, options = {}) {
  Object.assign(globalThis, { innerWidth: 800, innerHeight: 450 });
  const state = fixture(); state.app.dispose(); state.calls.length = 0;
  const window = new EventTarget(), classes = new Set();
  state.container.classList = { add: value => classes.add(value), contains: value => classes.has(value) };
  let app, handle, now = 0;
  const pending = new Map(); let nextTimer = 0;
  const timers = {
    setTimeout(fn, delay) { const id=++nextTimer;pending.set(id,{fn,delay,repeat:false});return id; },
    clearTimeout(id) { pending.delete(id); },
    setInterval(fn, delay) { const id=++nextTimer;pending.set(id,{fn,delay,repeat:true});return id; },
    clearInterval(id) { pending.delete(id); },
  };
  const location = new URL(options.href ?? 'http://127.0.0.1:5398/apps/launcher/');
  location.assign = value => state.calls.push(`navigate:${value}`);
  const context = createContext({ window, document:{body:state.container}, console, URL, URLSearchParams, AbortController,
    performance:{now:()=>now}, fetch:options.fetch ?? (async()=>Response.json({version:1,publications:[]})), Response, location, ...timers });
  const dependencies = { react:{...React,default:React}, 'react/jsx-runtime':jsx, three:THREE,
    '@app/runtime':runtime, '@app/runtime/ui':kit, '@app/runtime/ui/react':controls, '@app/runtime/ui/theme-choices':themeChoices,
    '@app/runtime/react':{...runtimeReact,mountApp(container,children,config){
      app=runtime.createApp(state.renderer,{...config,runtime:{...config.runtime,...options.input},autoStart:false});
      handle=runtimeReact.mountApp(container,children,{...config,app});return handle;
    }},
    '@react-three/fiber':Fiber, '@xr-build/sdk':sdk, '@xr-build/ui-kit':kit, '@xr-build/ui-kit/react':controls, '@xr-build/ui-kit/theme-choices':themeChoices,
    '@xr-build/react':{...bridge,mountXrbApp(container,children,config){
      app=sdk.createXrbApp(state.renderer,{...config,xrb:{...config.xrb,...options.input},autoStart:false});
      handle=bridge.mountXrbApp(container,children,{...config,app});return handle;
    }},
    lucide: await import(pathToFileURL(createRequire(path.join(core,'packages/ui-kit/package.json')).resolve('lucide')).href),
    ...(options.dependencies??{}),
  };
  const cache=new Map(),loading=new Map();
  async function load(name, parent=path.join(root,'src/main.tsx')) {
    if(options.aliases?.[name])name=options.aliases[name];
    if(name==='@xr-build/ui-kit-app'||name==='@app/ui-components')name=path.join(core,'embedded/projects/core/ui-kit/src/index.ts');
    const key=dependencies[name]?name:path.resolve(path.dirname(parent),name);
    if(cache.has(key))return cache.get(key);
    // Two importers of one file load it together; one load makes one module, or each gets its own copy of its state.
    if(loading.has(key))return loading.get(key);
    const work=(async()=>{
    if(dependencies[name]) {
      const values=dependencies[name];const module=new SyntheticModule(Object.keys(values),function(){for(const [k,v]of Object.entries(values))this.setExport(k,v);},{context});cache.set(key,module);return module;
    }
    if(name.endsWith('.css')){const module=new SyntheticModule([],()=>{},{context});cache.set(key,module);return module;}
    if(!name.startsWith('.')&&!path.isAbsolute(name)) {
      if(name.endsWith('.json')) {
        dependencies[name]={default:JSON.parse(await readFile(require.resolve(name),'utf8'))};return load(name,parent);
      }
      const values=await import(name);dependencies[name]=values;return load(name,parent);
    }
    const source=await readFile(key,'utf8');
    if(key.endsWith('.json')){const module=new SyntheticModule(['default'],function(){this.setExport('default',JSON.parse(source));},{context});cache.set(key,module);return module;}
    const code=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX},fileName:key}).outputText;
    const module=new SourceTextModule(code,{context,identifier:key,initializeImportMeta(meta){meta.env={VITE_XRB_LOCAL_PUBLICATIONS:{},VITE_APP_LOCAL_PUBLICATIONS:{},...options.env};}});
    // Return unlinked children: the VM links the shared graph exactly once. Recursively
    // linking here races when two app barrels import the same still-linking producer.
    cache.set(key,module);return module;
    })();
    loading.set(key,work);return work;
  }
  const link=module=>module.link((specifier,parent)=>load(specifier,parent.identifier));
  const module=await load(`./${options.entry??'main.tsx'}`);await link(module);await module.evaluate();await settle();
  // Use the renderer's React queue: a fixed delay can expire during a time-sliced Fiber update.
  async function act(work) {
    const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
    try { await React.act(async()=>{ await work(); }); }
    finally { if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous; }
  }
  return {...state,window,classes,location,exports:module.namespace,get app(){return app;},get handle(){return handle;},pending,act,
    async importEntry(entry='index.ts'){const imported=await load(`./${entry}`);if(imported.status==='unlinked')await link(imported);if(imported.status!=='evaluated')await imported.evaluate();return imported.namespace;},
    clock(value){now=value;},async fire(delay){
      await act(async()=>{
        for(const [id,timer]of [...pending])if(timer.delay===delay){if(!timer.repeat)pending.delete(id);timer.fn();}
        await settle();
      });
    },
    async dispose(){await handle?.dispose();app?.dispose();},
  };
}
