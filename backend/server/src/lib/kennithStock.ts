import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const rules = {
  clothing: { file: "basic_clothing", min: 5, max: 12 },
  accessories: { file: "hats_and_glasses", min: 3, max: 8 },
  relics: { file: "basic_relics", min: 2, max: 6 },
  petCare: { file: "basic_pet_care", min: 8, max: 20 },
} as const;
export type KennithCategory = keyof typeof rules;
export type KennithStock = { slug: string; category: KennithCategory; price: number; stock: number };

type CatalogEntry = Omit<KennithStock, "stock">;

function readKennithCategory(
  category: KennithCategory,
  seenSlugs: Set<string>,
): Array<{ slug: string; price: number }> {
  const raw = readFileSync(
    resolve(
      __dirname,
      `../../../../frontend/pet_items/tutorial/${rules[category].file}.json`,
    ),
    "utf8",
  );

  let catalog: unknown;

  try {
    catalog = JSON.parse(raw);
  } catch {
    throw new Error("Invalid Kennith catalog JSON");
  }

  if (!Array.isArray(catalog)) {
    throw new Error("Invalid Kennith catalog");
  }

  return catalog.map((item: unknown) => {
    if (
      !item ||
      typeof item !== "object" ||
      Array.isArray(item) ||
      !("slug" in item) ||
      !("price" in item)
    ) {
      throw new Error("Invalid Kennith catalog");
    }

    const { slug, price } = item;

    if (
      typeof slug !== "string" ||
      !slug ||
      slug.trim() !== slug ||
      slug.length > 100 ||
      seenSlugs.has(slug)
    ) {
      throw new Error("Invalid Kennith catalog");
    }

    if (
      typeof price !== "number" ||
      !Number.isSafeInteger(price) ||
      price <= 0 ||
      price > 2_147_483_647
    ) {
      throw new Error("Invalid Kennith price");
    }

    seenSlugs.add(slug);
    return { slug, price };
  });
}

export function kennithTradeCatalog(): CatalogEntry[] {
  const seenSlugs = new Set<string>();

  return (Object.keys(rules) as KennithCategory[]).flatMap(category => {
    const catalog = readKennithCategory(category, seenSlugs);

    return catalog.map(({ slug, price }) => ({
      slug,
      price,
      category,
    }));
  });
}

function hash(value: string): number {
  let result = 2166136261;

  for (const char of value) {
    result = Math.imul(
      result ^ char.charCodeAt(0),
      16777619,
    );
  }

  return result >>> 0;
}

// JSON remains the catalog authority. Both src/lib and dist/lib resolve here.
export function kennithDailyStock(day: number): KennithStock[] {
  return buildKennithStock(day);
}

export function getKennithStockSnapshot(day: number) {
  const catalog: CatalogEntry[] = [];
  const seed = buildKennithStock(day, catalog);

  return { seed, catalog };
}

function buildKennithStock(
  day: number,
  fullCatalog?: CatalogEntry[],
): KennithStock[] {
  if (!Number.isSafeInteger(day) || day < 0) {
    throw new Error("Invalid merchant day");
  }

  const seenSlugs = new Set<string>();

  return (Object.keys(rules) as KennithCategory[]).flatMap(category => {
    const rule = rules[category];
    const catalog = readKennithCategory(category, seenSlugs);

    if (catalog.length < 5) {
      throw new Error("Invalid Kennith catalog");
    }

    if (fullCatalog) {
      for (const { slug, price } of catalog) {
        fullCatalog.push({ slug, price, category });
      }
    }

    return catalog
      .map(({ slug, price }) => ({
        slug,
        price,
        rank: hash(`${day}:${category}:${slug}`),
      }))
      .sort((a, b) =>
        a.rank - b.rank || a.slug.localeCompare(b.slug),
      )
      .slice(0, 5)
      .map(({ slug, price }) => ({
        slug,
        category,
        price,
        stock:
          rule.min +
          hash(`${day}:${category}:stock:${slug}`) %
            (rule.max - rule.min + 1),
      }));
  });
}
