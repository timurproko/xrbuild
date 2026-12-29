import type { PackageList } from '../../packages.ts';

export interface PackagingRoutePort {
  packages: Pick<PackageList, 'list' | 'delete'>;
  openFolder(channel: string): Promise<string>;
}
