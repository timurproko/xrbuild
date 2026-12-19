// Draws the Hands page into hands.html before the page's other modules run (it is the first module script, so the
// document's header, view and side panel exist when page-identity.js, header-rates.js and hands.js look for them).
import { drawInto } from '../draw.tsx';
import { HandsPage } from './page.tsx';

drawInto(document.getElementById('hands-app')!, <HandsPage />);
