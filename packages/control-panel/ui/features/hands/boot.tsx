// Mounts the Hands page as a React root in hands.html before the page's other modules run (it is the first module script,
// so the header, the view and the side panel exist when page-identity.js, header-rates.js and hands.js look for them).
import { createRootMount } from '../../shared/mount.tsx';
import { HandsPage } from './page.tsx';

createRootMount().show(document.getElementById('hands-app')!, <HandsPage />);
