import { SearchIcon } from "@/components/ui/icons";

// A plain GET form: it works before any JavaScript has loaded.
export function SearchBox({
  defaultValue = "",
  className = "",
  autoFocus = false,
  id = "site-search",
  tone = "header",
}: {
  defaultValue?: string;
  className?: string;
  autoFocus?: boolean;
  id?: string;
  tone?: "header" | "page";
}) {
  return (
    <form action="/search" method="get" role="search" className={`relative ${className}`}>
      <label htmlFor={id} className="sr-only">
        Search gifts
      </label>
      <input
        id={id}
        name="q"
        type="search"
        defaultValue={defaultValue}
        autoFocus={autoFocus}
        placeholder="Search gifts"
        maxLength={100}
        autoComplete="off"
        className={`min-h-11 w-full rounded-full border-2 py-2 pl-5 pr-12 text-ink placeholder:text-muted ${
          tone === "page" ? "border-line bg-white" : "border-transparent bg-cream focus-visible:border-amber"
        }`}
      />
      <button type="submit" aria-label="Search" className="absolute right-1 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full text-brown hover:bg-peach">
        <SearchIcon />
      </button>
    </form>
  );
}
