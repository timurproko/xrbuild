/** Catalog namespaces identify ownership, not public publication routes. */
export function defaultProjectSlug(projectId: string | null | undefined): string {
  return String(projectId ?? '').replace(/^(?:bundled|workspace):/, '').split('/').at(-1) ?? '';
}

/** Installed services, not a manifest's stale publisher selection or configuration status. */
export function hasProjectPublishers(project: { publicationStandalone?: unknown; publication?: unknown }): boolean {
  return !!((project.publicationStandalone ?? project.publication) as { publishers?: unknown[] } | undefined)?.publishers?.length;
}
