export interface OpmlItem {
  title: string;
  feed: string;
  source?: string;
}

export function makeOpml(items: readonly OpmlItem[], title?: string): string;
