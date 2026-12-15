// Insert trusted bootstrap markup at the beginning of the explicit or implicit head. Skip only leading
// comments, the doctype, and the opening html tag; never match a head inside text or attributes.
export function prependDocumentHead(html: string, markup: string): string {
  const prologue = /^(?:\s|<!--[\s\S]*?-->|<!doctype(?=[\s>])(?:"[^"]*"|'[^']*'|[^'">])*>)*/i;
  const htmlTag = /^<html(?=[\s/>])(?:"[^"]*"|'[^']*'|[^'">])*>/i;
  const headTag = /^<head(?=[\s/>])(?:"[^"]*"|'[^']*'|[^'">])*>/i;
  const trivia = (offset: number) => html.slice(offset).match(prologue)?.[0].length ?? 0;
  let offset = trivia(0);
  offset += html.slice(offset).match(htmlTag)?.[0].length ?? 0;
  offset += trivia(offset);
  offset += html.slice(offset).match(headTag)?.[0].length ?? 0;
  return html.slice(0, offset) + markup + html.slice(offset);
}
