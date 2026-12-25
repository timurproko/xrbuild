// Arrow keys, Home, End and Escape inside an open menu. Its own module so a component can use it without loading
// navigation.js, whose imports start the page's loading indicator.
export function menuKeyboard(event,menu,close) {
  if(event.key==='Escape'){event.preventDefault();close();return;}
  if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
  const items=[...menu.querySelectorAll('[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]')].filter(el=>!el.disabled&&!el.hidden),at=items.indexOf(menu.ownerDocument.activeElement);
  if(!items.length)return;event.preventDefault();
  const next=event.key==='Home'?0:event.key==='End'?items.length-1:at<0?0:(at+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;
  items[next].focus();
}
