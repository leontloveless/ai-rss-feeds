const legacyFeedSlugs = new Map([["paulgraham", "paul-graham"]]);

export function catalogSlug(slug: string): string {
  return legacyFeedSlugs.get(slug) ?? slug;
}
