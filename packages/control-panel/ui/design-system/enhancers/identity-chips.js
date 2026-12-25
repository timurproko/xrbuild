

export function emojiFavicon(emoji,filter=''){const style=filter?` style="filter:${filter}"`:'';const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><text y="50" x="32" text-anchor="middle" font-size="50"${style}>${emoji}</text></svg>`;return`data:image/svg+xml,${encodeURIComponent(svg)}`;}

export function setPageIdentity(product,emoji,filter=''){document.title=`XR Build · ${product}`;let link=document.querySelector('link[rel="icon"]');if(!link){link=document.createElement('link');link.rel='icon';document.head.append(link);}link.href=emojiFavicon(emoji,filter);}

export function updateRebuildChip(chip,status,readyLabel=''){const active=!!status.componentsNeedRebuild||!status.exists||status.outdated;chip.className=`chip ${active?'rebuild':'good'}`;chip.textContent=active?'Rebuild':readyLabel;chip.title=status.componentsNeedRebuild?'Rebuild needed':!status.exists?'Rebuild required':status.outdated?'Rebuild available':'';chip.hidden=!active;return active;}

export function updateRestartChip(chip,outdated){const active=!!outdated;chip.className='chip warn';chip.textContent='Restart';chip.title='Restart available';chip.hidden=!active;return active;}
