import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";

const slugSchema = z.string().min(1);

const eligibilitySchema = z.array(
  z.object({ slug: slugSchema }),
);

const relicSchema = z.array(
  z.object({
    slug: slugSchema,
    name: z.string().min(1),
  }).passthrough(),
);

const careItemSchema = z.object({
  slug: slugSchema,
  name: z.string().min(1),
  effects: z.record(z.string(), z.number())
    .refine(effects => Object.keys(effects).length > 0),
}).passthrough();

function read(name: string): unknown {
  const path = resolve(
    __dirname,
    `../../../../frontend/pet_items/${name}.json`,
  );

  return JSON.parse(readFileSync(path, "utf8"));
}

export function getBasicRelics(): {
  slug: string;
  name: string;
}[] {
  return relicSchema.parse(read("tutorial/basic_relics"));
}

export function getTutorialCare(): {
  slug: string;
  name: string;
  effects: Record<string, number>;
}[] {
  const eligible = eligibilitySchema.parse(
    read("tutorial/basic_pet_care"),
  );

  const slugs = new Set(eligible.map(item => item.slug));
  const catalog = z.array(z.unknown()).parse(read("care_items"));

  return catalog
    .filter(item =>
      typeof item === "object" &&
      item !== null &&
      "slug" in item &&
      typeof item.slug === "string" &&
      slugs.has(item.slug),
    )
    .map(item => careItemSchema.parse(item));
}
