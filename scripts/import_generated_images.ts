// Imports generated (AI) recipe photos (agents/bug_fix_and_improvements.md, D6): for each image in a folder named
// <recipe_id>.png / .jpg / .jpeg / .webp, crops it square, writes public/recipes/<id>-800.webp and -400.webp (same
// sizes and quality as scripts/fetch_recipe_images.ts) and records it in data/recipe_images.json as generated, so the
// recipe page says "the photo is generated" instead of linking a source.
// Usage: node scripts/import_generated_images.ts <folder> [--replace]
//   --replace  also replace recipes that already have a photo (default: only recipes without one)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DB = path.join(ROOT, "data", "recipe_images.json");
const OUT_DIR = path.join(ROOT, "public", "recipes");
const RECIPES = path.join(ROOT, "data", "recipes.json");

const [dir, ...flags] = process.argv.slice(2);
if (!dir) {
  console.error("Usage: node scripts/import_generated_images.ts <folder> [--replace]");
  process.exit(1);
}
const replace = flags.includes("--replace");
const ids = new Set((JSON.parse(fs.readFileSync(RECIPES, "utf8")).recipes as { id: string }[]).map((r) => r.id));
const db = JSON.parse(fs.readFileSync(DB, "utf8")) as Record<string, Record<string, unknown>>;
const today = new Date().toISOString().slice(0, 10);

let done = 0;
for (const name of fs.readdirSync(dir).sort()) {
  const m = name.match(/^([a-z0-9_]+)\.(png|jpe?g|webp)$/i);
  if (!m) continue;
  const id = m[1]!;
  if (!ids.has(id)) {
    console.warn(`skip ${name}: no recipe with id ${id}`);
    continue;
  }
  if (db[id] && !replace) {
    console.log(`skip ${id}: already has a photo (use --replace)`);
    continue;
  }
  const buf = fs.readFileSync(path.join(dir, name));
  for (const size of [800, 400])
    await sharp(buf)
      .resize(size, size, { fit: "cover", position: "attention" })
      .webp({ quality: size === 800 ? 74 : 70 })
      .toFile(path.join(OUT_DIR, `${id}-${size}.webp`));
  db[id] = { file: `/recipes/${id}-400.webp`, generated: true, fetched: today };
  done++;
  console.log(`ok ${id}`);
}
fs.writeFileSync(DB, JSON.stringify(db, null, 2) + "\n");
console.log(`${done} photos imported`);
