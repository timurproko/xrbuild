/** Where the panel serves an app: each segment of a nested app id is encoded alone, so its slashes stay path separators. */
export const projectUrl = (id: string) => `/api/projects/${id.split('/').map(encodeURIComponent).join('/')}`;

export interface IconProject {
  id: string;
  icon?: { mtimeMs?: number | null; custom?: boolean; drawing?: string | null } | null;
  manifest?: { iconColor?: string; iconShape?: string } | null;
}

/** An app's icon. The query names what the icon is drawn from (its own file's time, or the default sphere's drawing, colour
 *  and shape), so a cached copy never outlives a change to it. */
export const appIconSrc = (p: IconProject) => `${projectUrl(p.id)}/icon?t=${p.icon?.custom ? p.icon.mtimeMs ?? 0
  : `${p.icon?.drawing ?? 0}-${p.manifest?.iconColor ?? 'blue'}-${p.manifest?.iconShape ?? 'sphere'}`}`;

/** The plain default sphere an app shows when its icon fails to load: a static file of the panel, since the design
 *  system keeps inline SVG out of app code. */
export const APP_ICON_FALLBACK = '/shared/app-icon-fallback.svg';
