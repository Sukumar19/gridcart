import { getCategories, getProducts } from "@/lib/shop/api";
import { toApiQuery, type Filters } from "@/lib/shop/query";
import { EmptyResults } from "./empty-results";
import { FilterPanel } from "./filter-panel";
import { ListingProvider } from "./listing-provider";
import { Pagination } from "./pagination";
import { ProductGrid } from "./product-card";
import { ResultsBar } from "./results-bar";

// Shared by the shop, a category page and search. `filters` mirror the URL; `apiFilters` add a category page's own filter.
export async function ListingView({
  basePath,
  filters,
  apiFilters = filters,
  lockedSlug,
}: {
  basePath: string;
  filters: Filters;
  apiFilters?: Filters;
  lockedSlug?: string;
}) {
  const [groups, data] = await Promise.all([getCategories(), getProducts(toApiQuery(apiFilters))]);

  return (
    <ListingProvider>
      <div className="grid gap-8 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <aside aria-label="Filters" className="hidden lg:block">
          <div className="sticky top-28 max-h-[calc(100dvh-8rem)] overflow-y-auto rounded-card bg-white p-5 shadow-sm">
            <FilterPanel groups={groups} lockedSlug={lockedSlug} />
          </div>
        </aside>

        <section aria-label="Results" className="min-w-0">
          <ResultsBar total={data.total} groups={groups} lockedSlug={lockedSlug} />
          <div className="transition-opacity group-data-pending/listing:opacity-50 motion-reduce:transition-none">
            {data.items.length > 0 ? <ProductGrid products={data.items} /> : <EmptyResults pageTooHigh={data.total > 0} />}
          </div>
          <Pagination basePath={basePath} filters={filters} totalPages={data.totalPages} />
        </section>
      </div>
    </ListingProvider>
  );
}
