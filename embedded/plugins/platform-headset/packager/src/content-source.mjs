/** Content location never selects the Android shell or presentation mode. */
export function launcherRoute(value) {
 if(typeof value!=='string'||!value)throw Error('Publish the WebXR app or select a publisher before building its headset package');
 if(/[%\\\s]/.test(value))throw Error('The WebXR launch URL must be a clean HTTPS route');
 const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.pathname.includes('%'))throw Error('The WebXR launch URL must be a clean HTTPS route');
 if(!u.pathname.endsWith('/'))u.pathname+='/';return{url:u.href,host:u.host,scopePath:u.pathname};
}
export function contentSource(embed, launchUrl) {
 return embed !== false ? Object.freeze({kind:'bundled'}) : Object.freeze({kind:'published',...launcherRoute(launchUrl)});
}
export function startMode(value) {
 if(value===undefined)return 'immersive';
 if(!['immersive','framed'].includes(value))throw Error('Headset start mode must be immersive or framed');
 return value;
}
export function launchQuery(mode, local=false) { return '?app-xr='+(startMode(mode)==='immersive'?'enter':'framed')+(local?'&app-local=1':''); }
