// Find a real opening head tag, or where the browser would create an implicit head.
// Never insert inside a comment, doctype or quoted attribute value.
export function documentHeadOffset(html: string): number {
  const prologue = /^(?:\s|<!--[\s\S]*?-->|<!doctype(?=[\s>])(?:"[^"]*"|'[^']*'|[^'">])*>)*/i;
  const htmlTag = /^<html(?=[\s/>])(?:"[^"]*"|'[^']*'|[^'">])*>/i;
  const headTag = /^<head(?=[\s/>])(?:"[^"]*"|'[^']*'|[^'">])*>/i;
  const trivia = (offset: number) => html.slice(offset).match(prologue)?.[0].length ?? 0;
  let offset = trivia(0);
  offset += html.slice(offset).match(htmlTag)?.[0].length ?? 0;
  offset += trivia(offset);
  return offset + (html.slice(offset).match(headTag)?.[0].length ?? 0);
}
