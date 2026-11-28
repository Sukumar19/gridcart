export type RawSearchParams = Record<string, string | string[] | undefined>;

export const GROUPS = ["type", "occasion", "recipient"] as const;
export type GroupSlug = (typeof GROUPS)[number];

export const PAGE_SIZE = 12;

export const SORT_OPTIONS = [
  { value: "newest", label: "Newest" },
  { value: "featured", label: "Featured" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
] as const;

export interface Filters {
  q: string;
  type: string[];
  occasion: string[];
  recipient: string[];
  personalised: boolean;
  inStock: boolean;
  minPrice: string;
  maxPrice: string;
  sort: string;
  page: number;
}

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

const slugList = (value: string | string[] | undefined) =>
  (first(value) ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => /^[a-z0-9-]{1,140}$/.test(s))
    .slice(0, 20);

const rupees = (value: string | string[] | undefined) => {
  const text = first(value)?.trim() ?? "";
  return /^\d{1,7}$/.test(text) ? text : "";
};

// Anything in the URL that is not understood is ignored, so a mistyped link still shows a normal page.
export function parseFilters(params: RawSearchParams): Filters {
  const q = (first(params.q) ?? "").trim().slice(0, 100);
  const allowed = [...SORT_OPTIONS.map((s) => s.value), "relevance"] as string[];
  const requested = first(params.sort) ?? "";
  const page = Number(first(params.page));

  return {
    q,
    type: slugList(params.type),
    occasion: slugList(params.occasion),
    recipient: slugList(params.recipient),
    personalised: first(params.personalised) === "true",
    inStock: first(params.inStock) === "true",
    minPrice: rupees(params.minPrice),
    maxPrice: rupees(params.maxPrice),
    sort: allowed.includes(requested) ? requested : "",
    page: Number.isInteger(page) && page >= 1 && page <= 10_000 ? page : 1,
  };
}

export const defaultSort = (f: Filters) => (f.q ? "relevance" : "newest");

// What the API is asked for. Primitive strings only, so the result can be cached per distinct query.
export function toApiQuery(f: Filters, pageSize = PAGE_SIZE): string {
  const search = new URLSearchParams();
  if (f.q) search.set("q", f.q);
  for (const group of GROUPS) if (f[group].length) search.set(group, f[group].join(","));
  if (f.personalised) search.set("personalised", "true");
  if (f.inStock) search.set("inStock", "true");
  if (f.minPrice) search.set("minPrice", f.minPrice);
  if (f.maxPrice) search.set("maxPrice", f.maxPrice);
  search.set("sort", f.sort || defaultSort(f));
  if (f.page > 1) search.set("page", String(f.page));
  search.set("pageSize", String(pageSize));
  return `?${search.toString()}`;
}

// Link-friendly version: leaves out values that are just the defaults.
export function toSearchParams(f: Filters): URLSearchParams {
  const search = new URLSearchParams();
  if (f.q) search.set("q", f.q);
  for (const group of GROUPS) if (f[group].length) search.set(group, f[group].join(","));
  if (f.personalised) search.set("personalised", "true");
  if (f.inStock) search.set("inStock", "true");
  if (f.minPrice) search.set("minPrice", f.minPrice);
  if (f.maxPrice) search.set("maxPrice", f.maxPrice);
  if (f.sort && f.sort !== defaultSort(f)) search.set("sort", f.sort);
  if (f.page > 1) search.set("page", String(f.page));
  return search;
}

export function hrefFor(pathname: string, f: Filters): string {
  const text = toSearchParams(f).toString();
  return text ? `${pathname}?${text}` : pathname;
}

export function activeFilterCount(f: Filters): number {
  return f.type.length + f.occasion.length + f.recipient.length + Number(f.personalised) + Number(f.inStock) + Number(Boolean(f.minPrice || f.maxPrice));
}
