/**
 * Red Bull Flavor Radar - Automated Discovery Bot (v5.2.4)
 * Crawls product registry feeds and adds strictly verified, deduplicated
 * Red Bull flavors to the Google Sheet using authenticated POST requests.
 */

const API_ENDPOINT = "https://script.google.com/macros/s/AKfycbzbHsQ7Sbr2jp5FgPt4zGDQ7aFSyNi841TB4xToO3VxI1lJjLw2XW2hbUxbmvt42ZJE/exec";

// Public global registries and flavor feeds (OpenFoodFacts API v2)
const REGISTRY_SOURCES = [
  "https://world.openfoodfacts.org/cgi/search.pl?search_terms=Red+Bull+Edition&search_simple=1&action=process&json=1&page_size=100",
  "https://world.openfoodfacts.org/cgi/search.pl?search_terms=Red+Bull+Sugarfree&search_simple=1&action=process&json=1&page_size=100"
];

const RESTAURANT_AND_GARBAGE_TERMS = [
  "tgi friday", "friday's", "fridays", "yard house", "applebee", "chili's", "chilis",
  "sonic", "dutch bros", "scooter", "7 brew", "human bean", "starbucks", "dunkin",
  "buffalo wild", "dave & buster", "hooters", "twin peaks", "cheesecake factory",
  "slush", "slushie", "slushy", "smoothie", "cocktail", "mocktail", "spritzer",
  "margarita", "mojito", "vodka", "jager", "jäger", "jagerbomb", "tequila", "rum",
  "gin", "whiskey", "bourbon", "mixer", "infusion", "italian soda", "lotus", "rebel",
  "bar ", "grill", "cafe", "café", "pub ", "tavern", "restaurant", "bistro", "lounge",
  "menu", "multipack", "pack of", "case of", "canister", "dispenser", "merch",
  "cooler", "fridge", "hat", "cap", "shirt", "tray", "pallet", "barcode", "sample",
  "unknown", "boisson", "bebida", "zuckerfrei", "ohne zucker", "sans sucre",
  "sin azucar", "sin azúcar", "senza zucchero", "edicion", "edición", "edizione",
  "édition", "geschmack", "gusto", "sabor", "canette", "lata", "dose", "energydrink",
  "napoj", "napój", "juoma", "drik", "drank", "energidryck", "energiajuoma"
];

const FLAVOR_SIGNALS = [
  "berry", "blueberry", "juneberry", "blackberry", "raspberry", "acai", "elderberry",
  "lime", "sudachi", "peach", "nectarine", "apricot", "apple", "fuji", "ginger",
  "grape", "muscat", "kyoho", "watermelon", "tropical", "coconut", "vanilla", "plum",
  "pear", "cinnamon", "curuba", "elderflower", "sakura", "cherry", "pomegranate",
  "cola", "orange", "tangerine", "mango", "citrus", "grapefruit", "fig", "kiwi",
  "passionfruit", "lychee", "mikan", "woodruff", "dragon fruit", "dragonfruit",
  "cranberry", "strawberry", "lemon", "tonic", "mate", "orchard", "spiced",
  "kaktus", "cactus", "lilac", "ruby"
];

// Existing color/edition words that by themselves (without a specific flavor name) are ambiguous duplicates
const GENERIC_EDITION_ONLY_PATTERN = /^(?:red\s+bull\s+)?(?:the\s+)?(?:red|blue|sea\s+blue|yellow|green|amber|pink|purple|orange|peach|coconut|ice|iced|silver|white|gold|golden|summer|winter|spring|autumn|fall|sugar\s*free|sugarfree|zero|original)\s*(?:edition)?\s*(?:sugar\s*free|sugarfree|zero)?$/i;

function cleanTitle(raw) {
  if (!raw) return "";
  let name = String(raw).trim();
  // Remove enclosing quotes
  name = name.replace(/^["'“”‘’]+|["'“”‘’]+$/g, "");
  // Remove parenthetical volume/sizes e.g. (250ml), (8.4 fl oz)
  name = name.replace(/\(\s*\d+(\.\d+)?\s*(ml|oz|fl\.?\s*oz|cl|l|g)\s*\)/gi, "");
  // Remove bare volume/sizes: 250ml, 355ml, 12 fl oz, 8.4oz, 473ml, etc.
  name = name.replace(/\b\d+(\.\d+)?\s*(ml|oz|fl\.?\s*oz|cl|l|liter|liters|g)\b/gi, "");
  // Remove pricing, barcodes or pack tags: e.g. "£1.95", "6x4", "4 pack", "case"
  name = name.replace(/[$£€]\s*\d+(\.\d+)?/g, "");
  name = name.replace(/\b\d+\s*x\s*\d+\b/gi, "");
  name = name.replace(/\b\d+\s*-?\s*pack\b/gi, "");
  // Strip trailing dashes and punctuation
  name = name.replace(/[-–—_|:,]+$/, "").replace(/^[-–—_|:,]+/, "").trim();
  name = name.replace(/\s+/g, " ");
  return name;
}

function hasValidBrandMetadata(prod) {
  if (!prod || typeof prod !== "object") return true;
  const rawBrands = String(prod.brands || "").toLowerCase().trim();
  const brandTags = Array.isArray(prod.brands_tags)
    ? prod.brands_tags.map(t => String(t).toLowerCase())
    : [];

  if (!rawBrands && brandTags.length === 0) return true;

  // Reject if a third-party restaurant brand is listed
  if (RESTAURANT_AND_GARBAGE_TERMS.some(term => rawBrands.includes(term))) {
    return false;
  }

  const matchesRedBull =
    rawBrands.includes("red bull") ||
    rawBrands.includes("redbull") ||
    rawBrands.includes("krating daeng") ||
    brandTags.some(t => t.includes("red-bull") || t.includes("redbull") || t.includes("krating-daeng"));

  return matchesRedBull;
}

function isLegitimateFlavor(name, prod) {
  if (!name || name.length < 10 || name.length > 75) return false;
  if (!hasValidBrandMetadata(prod)) return false;

  // Reject commas / pipe / slash restaurant menu formatting (e.g. "TGI Friday's, Red Bull Passion Slush")
  if (name.includes(",") || name.includes("|")) return false;

  // Reject non-Latin scripts / garbled encoding
  if (/[^\x20-\x7E\u00C0-\u00FF&'()-]/.test(name)) return false;

  const lower = name.toLowerCase().trim();

  // Require clean Red Bull product naming prefix (never "Some Restaurant Red Bull ...")
  const hasCleanPrefix =
    lower.startsWith("red bull ") ||
    lower.startsWith("organics by red bull") ||
    lower.startsWith("krating daeng ") ||
    /^the\s+[a-z\s]+\s+edition\b/.test(lower);
  if (!hasCleanPrefix) return false;

  // Reject restaurant, bar, slush, cocktail, foreign-language & merch garbage
  if (RESTAURANT_AND_GARBAGE_TERMS.some(term => lower.includes(term))) return false;

  // Reject generic base/color-only titles like "Red Bull Blue Edition" or "the blue edition"
  if (GENERIC_EDITION_ONLY_PATTERN.test(lower)) return false;
  if (/^red\s+bull\s+(energy\s+drink|sugar\s*free|sugarfree|zero|edition)\s*$/i.test(lower)) return false;

  // Must include a real distinguishing flavor keyword
  return FLAVOR_SIGNALS.some(sig => lower.includes(sig));
}

function normalizeTextTokens(name) {
  const lower = String(name || "").toLowerCase();
  const isSf = lower.includes("sugar free") || lower.includes("sugarfree") || /\bzero\b/.test(lower);
  const stopWords = new Set([
    "red", "bull", "the", "edition", "energy", "drink", "can", "bottle",
    "sugar", "free", "sugarfree", "zero", "flavor", "flavour", "original",
    "edition:", "by", "organics", "limited", "us", "uk", "eu", "europe",
    "japan", "exclusive", "winter", "summer", "spring", "autumn", "fall"
  ]);

  const rawTokens = lower
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(t => t.length > 1 && !/^\d{4}$/.test(t) && !stopWords.has(t));

  const uniqueTokens = Array.from(new Set(rawTokens)).sort();
  return {
    exact: lower.replace(/[^a-z0-9]/g, ""),
    sf: isSf,
    tokens: uniqueTokens,
    signature: `${isSf ? "sf" : "reg"}:${uniqueTokens.join("-")}`
  };
}

function isDuplicateFlavor(candidateName, existingList) {
  const cand = normalizeTextTokens(candidateName);
  if (!cand.exact || cand.tokens.length === 0) return true;

  for (const existing of existingList) {
    const ex = normalizeTextTokens(existing);
    if (cand.exact === ex.exact) return true;
    if (cand.sf === ex.sf && cand.signature === ex.signature) return true;

    // If same sugar-free tier and every meaningful flavor token of candidate is already in existing (or vice-versa)
    if (cand.sf === ex.sf && cand.tokens.length > 0 && ex.tokens.length > 0) {
      const exSet = new Set(ex.tokens);
      const candSet = new Set(cand.tokens);
      const candSubsetOfEx = cand.tokens.every(t => exSet.has(t));
      const exSubsetOfCand = ex.tokens.every(t => candSet.has(t));
      if (candSubsetOfEx || exSubsetOfCand) return true;
    }
  }
  return false;
}

async function runFlavorRadar() {
  const dryRun = process.argv.includes("--dry-run");
  const adminSecret = String(
    process.env.REDBULL_ADMIN_API_SECRET || process.env.ADMIN_API_SECRET || ""
  ).trim();

  console.log(`📡 [Flavor Radar Bot v5.2.4] Starting discovery scan${dryRun ? " (DRY RUN)" : ""}...`);

  // 1. Fetch current catalog from Google Sheet
  let currentCatalog = [];
  try {
    const res = await fetch(API_ENDPOINT);
    const json = await res.json();
    if (json.status === "ok" && Array.isArray(json.flavors)) {
      currentCatalog = json.flavors.map(f => String(f.name || "").trim()).filter(Boolean);
      console.log(`✅ Loaded ${currentCatalog.length} existing catalog entries from Google Sheet.`);
    }
  } catch (err) {
    console.error("❌ Failed to fetch current catalog:", err.message);
    process.exit(1);
  }

  // 2. Query Public Databases
  const candidateFlavors = new Map();
  const seenSignatures = new Set();

  for (const sourceUrl of REGISTRY_SOURCES) {
    try {
      console.log("🔍 Querying registry source...");
      const response = await fetch(sourceUrl, {
        headers: { "User-Agent": "RedBullTracker-DiscoveryBot/5.2.0 (contact@briandivacox.com)" }
      });
      const text = await response.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch (e) {
        continue;
      }

      if (data && Array.isArray(data.products)) {
        for (const prod of data.products) {
          const rawName = prod.product_name_en || prod.product_name;
          const cleaned = cleanTitle(rawName);

          if (!isLegitimateFlavor(cleaned, prod)) continue;

          const norm = normalizeTextTokens(cleaned);
          const dedupKey = norm.signature;
          if (!candidateFlavors.has(dedupKey) && !seenSignatures.has(dedupKey)) {
            const lower = cleaned.toLowerCase();
            const isSf = norm.sf;
            const isSeasonal =
              lower.includes("summer") ||
              lower.includes("winter") ||
              lower.includes("spring") ||
              lower.includes("ice edition") ||
              lower.includes("iced edition");

            seenSignatures.add(dedupKey);
            candidateFlavors.set(dedupKey, {
              name: cleaned,
              sf: isSf,
              discontinued: false,
              seasonal: isSeasonal,
              country: String(prod.countries || "").trim()
            });
          }
        }
      }
    } catch (e) {
      console.warn(`⚠️ Registry query warning: ${e.message}`);
    }
  }

  console.log(`🔍 Total unique verified Red Bull candidates: ${candidateFlavors.size}`);

  // 3. Compare with existing catalog (case-insensitive + canonical token dedup)
  const newDiscoveries = [];
  const acceptedNames = [...currentCatalog];
  for (const flavorObj of candidateFlavors.values()) {
    if (!isDuplicateFlavor(flavorObj.name, acceptedNames)) {
      newDiscoveries.push(flavorObj);
      acceptedNames.push(flavorObj.name);
    }
  }

  console.log(`✨ New flavors discovered: ${newDiscoveries.length}`);

  if (newDiscoveries.length === 0) {
    console.log("🎉 All scanned flavors are already cataloged. No new additions needed.");
    return;
  }

  if (dryRun) {
    console.log("🧪 [DRY RUN] Would add:", newDiscoveries);
    return;
  }

  if (!adminSecret) {
    console.error("❌ REDBULL_ADMIN_API_SECRET env var is required to authenticate batchAdd writes.");
    process.exit(1);
  }

  // 4. Send discovered flavors to Google Apps Script backend
  console.log(`📤 Sending ${newDiscoveries.length} verified new flavors to Google Sheet...`);
  try {
    const postRes = await fetch(API_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "batchAdd",
        adminSecret: adminSecret,
        flavors: newDiscoveries
      })
    });
    const postJson = await postRes.json();
    if (postJson.status !== "ok") {
      console.error("❌ Google Sheet rejected batchAdd:", postJson);
      process.exit(1);
    }
    console.log("✅ Google Sheet Response:", postJson);
    console.log(`🏆 Successfully added ${postJson.addedCount || 0} new flavors to your tracker!`);
  } catch (err) {
    console.error("❌ Failed to push new discoveries to Google Sheet:", err.message);
    process.exit(1);
  }
}

if (require.main === module) {
  runFlavorRadar();
}

module.exports = {
  cleanTitle,
  hasValidBrandMetadata,
  isLegitimateFlavor,
  normalizeTextTokens,
  isDuplicateFlavor
};
