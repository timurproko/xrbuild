export function publisherAccessHtml(status: Record<string, any> | null | undefined, options?: { disabled?: boolean; busy?: string | null }): string;
export function publisherAccessShown(status: Record<string, any> | null | undefined): boolean;
export function publisherAccessExplains(status: Record<string, any> | null | undefined): boolean;
export function publicationResultHtml(options: { tone: string; title: string; message: string; configureHref?: string | null; attributes?: string }): string;
