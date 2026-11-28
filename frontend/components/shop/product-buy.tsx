"use client";

import { useState } from "react";
import type { ProductPageData, StoreSettings } from "@/lib/shop/types";
import { ProductGallery } from "./product-gallery";
import { PurchasePanel } from "./purchase-panel";

// Gallery and purchase options share one selection, so choosing a colour shows that colour's photo.
export function ProductBuy({ product, settings }: { product: ProductPageData; settings: StoreSettings | null }) {
  const [index, setIndex] = useState(0);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-12">
      <ProductGallery images={product.images} name={product.name} index={index} onIndex={setIndex} />
      <PurchasePanel
        product={product}
        settings={settings}
        onVariant={(variant) => {
          const linked = product.images.findIndex((image) => image.variantId === variant.id);
          if (linked >= 0) setIndex(linked);
        }}
      />
    </div>
  );
}
