// Product, inventory and category screens all show the same catalogue, so any change refreshes them together.
export const isCatalogueKey = (key: unknown): boolean =>
  typeof key === "string" && /^\/admin\/(products|inventory|categories)/.test(key);
