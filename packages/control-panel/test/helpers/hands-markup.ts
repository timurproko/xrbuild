import { renderUi } from './render-ui.ts';

/** A Hands component as its first paint draws it: rendered to static HTML. */
export const renderHands = (file: string, name: string, props: object = {}): Promise<string> => renderUi(`features/hands/${file}`, name, props);

/** The whole Hands page's markup. */
export const handsMarkup = () => renderHands('page.tsx', 'HandsPage');
