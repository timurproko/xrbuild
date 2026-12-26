/** Install before app modules run; lazy-loading panel UI must not lose early runtime notices. Preview only. */
// The toast is a React component, and the app may have no import map for React. The scopes reach only modules the panel
// serves. They go into the app's own import map when it has one: a browser without support for several import maps
// (Chrome before 133) would reject the app's map if a second one came first.
const reactScopes = ({ scopes: Object.fromEntries(['/design-system/', '/features/', '/shared/'].map(scope => [scope, {
  react: '/vendor/react.js', 'react/jsx-runtime': '/vendor/react-jsx-runtime.js', 'react-dom': '/vendor/react-dom.js', 'react-dom/client': '/vendor/react-dom-client.js',
}])) });
export function previewNoticesDocument(html: string): string {
  const existing = /<script type="importmap">([\s\S]*?)<\/script>/.exec(html);
  const mapped = existing
    ? html.replace(existing[0], () => { let map: { scopes?: object }; try { map = JSON.parse(existing[1]!); } catch { return existing[0]; } return `<script type="importmap">${JSON.stringify({ ...map, scopes: { ...map.scopes, ...reactScopes.scopes } })}</script>`; })
    : html;
  const bootstrap = `${existing ? '' : `<script type="importmap">${JSON.stringify(reactScopes)}</script>`}<script>document.addEventListener('app-runtime-notice',event=>{
    const detail=event.detail;if(!detail||typeof detail.message!=='string')return;
    let removed=false,card;
    detail.notice={remove(){removed=true;card?.close(true);}};
    import('/features/shell/preview-notices.js').then(async({previewNotice})=>{
      card=await previewNotice(detail.message,()=>removed);if(removed)card.close(true);
    }).catch(()=>{
      if(removed)return;
      const fallback=document.createElement('p');fallback.setAttribute('role','status');fallback.textContent=detail.message;
      Object.assign(fallback.style,{position:'fixed',bottom:'16px',right:'16px',padding:'12px',background:'#20242b',color:'#fff',zIndex:'2147483647'});
      document.body.append(fallback);card={close(){fallback.remove();}};
    });
  });</script>`;
  return /<head(?:\s[^>]*)?>/i.test(mapped) ? mapped.replace(/<head(?:\s[^>]*)?>/i, head => head + bootstrap) : bootstrap + mapped;
}
