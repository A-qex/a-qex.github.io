/**
 * build-data.js
 * ---------------------------------------------------------
 * Pulls the full list of vehicle makes and their models from
 * the NHTSA vPIC API (free, no key, US government data) and
 * writes one JSON file per brand into /data/brands/.
 *
 * Run this ONCE (or periodically, e.g. monthly via GitHub Actions)
 * to regenerate your dataset. Your website itself should NOT call
 * vPIC live on every visitor search -- it should just read the
 * JSON files this script produces. That keeps your GitHub Pages
 * site fast, free, and immune to rate limits.
 *
 * Usage:
 *   node build-data.js
 *
 * Requires Node 18+ (built-in fetch). No dependencies needed.
 * ---------------------------------------------------------
 */

const fs = require("fs");
const path = require("path");

const OUTPUT_DIR = path.join(__dirname, "data", "brands");
const INDEX_FILE = path.join(__dirname, "data", "index.json");

// Be polite to the free government API -- small delay between calls
const DELAY_MS = 150;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function slugify(str) {
  return str
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

async function fetchJSON(url) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Request failed (${res.status}): ${url}`);
  }
  return res.json();
}

async function getAllMakes() {
  const url = "https://vpic.nhtsa.dot.gov/api/vehicles/getallmakes?format=json";
  const data = await fetchJSON(url);
  // data.Results = [{ Make_ID, Make_Name }, ...]
  return data.Results.map((m) => ({
    id: m.Make_ID,
    name: m.Make_Name.trim(),
  }));
}

async function getModelsForMake(makeName) {
  const url = `https://vpic.nhtsa.dot.gov/api/vehicles/getmodelsformake/${encodeURIComponent(
    makeName
  )}?format=json`;
  const data = await fetchJSON(url);
  // data.Results = [{ Make_ID, Make_Name, Model_ID, Model_Name }, ...]
  return data.Results.map((m) => ({
    id: m.Model_ID,
    name: m.Model_Name.trim(),
  }));
}

async function main() {
  console.log("Fetching full make list from NHTSA vPIC...");
  const makes = await getAllMakes();
  console.log(`Found ${makes.length} makes.`);

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const brandIndex = [];

  for (let i = 0; i < makes.length; i++) {
    const make = makes[i];
    const slug = slugify(make.name);

    try {
      const models = await getModelsForMake(make.name);

      // Skip makes with no model data (lots of tiny/defunct makes in vPIC)
      if (models.length === 0) {
        console.log(`[${i + 1}/${makes.length}] ${make.name}: no models, skipping`);
        continue;
      }

      const brandData = {
        id: make.id,
        name: make.name,
        slug,
        logo: `logos/${slug}.svg`, // you supply these -- see notes below
        models: models.map((mo) => ({
          id: mo.id,
          name: mo.name,
          slug: slugify(mo.name),
        })),
      };

      fs.writeFileSync(
        path.join(OUTPUT_DIR, `${slug}.json`),
        JSON.stringify(brandData, null, 2)
      );

      brandIndex.push({
        name: make.name,
        slug,
        modelCount: models.length,
      });

      console.log(
        `[${i + 1}/${makes.length}] ${make.name}: ${models.length} models saved`
      );
    } catch (err) {
      console.error(`[${i + 1}/${makes.length}] ${make.name}: FAILED - ${err.message}`);
    }

    await sleep(DELAY_MS);
  }

  // Sort index alphabetically and write it
  brandIndex.sort((a, b) => a.name.localeCompare(b.name));
  fs.writeFileSync(INDEX_FILE, JSON.stringify(brandIndex, null, 2));

  console.log(`\nDone. ${brandIndex.length} brands written to ${OUTPUT_DIR}`);
  console.log(`Brand index written to ${INDEX_FILE}`);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
