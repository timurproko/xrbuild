/** Install before app modules run; lazy-loading panel UI must not lose early runtime notices. Preview only. */
// The toast is a React component, and the app has no import map for React. A scoped map reaches only modules the panel
// serves, so it neither replaces nor depends on an import map of the app's own.
const reactScopes = JSON.stringify({ scopes: Object.fromEntries(['/design-system/', '/features/', '/shared/'].map(scope => [scope, {
  react: '/vendor/react.js', 'react/jsx-runtime': '/vendor/react-jsx-runtime.js', 'react-dom': '/vendor/react-dom.js', 'react-dom/client': '/vendor/react-dom-client.js',
}])) });
export function previewNoticesDocument(html: string): string {
  const bootstrap = `<script type="importmap">${reactScopes}</script><script>document.addEventListener('app-runtime-notice',event=>{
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
  return /<head(?:\s[^>]*)?>/i.test(html) ? html.replace(/<head(?:\s[^>]*)?>/i, head => head + bootstrap) : bootstrap + html;
}
