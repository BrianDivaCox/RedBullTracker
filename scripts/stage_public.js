const fs = require("fs");
const path = require("path");

const rootDir = path.resolve(__dirname, "..");
const siteDir = path.join(rootDir, "_site");

// Clean staging directory
fs.rmSync(siteDir, { recursive: true, force: true });
fs.mkdirSync(siteDir, { recursive: true });

// Required public web files
const requiredFiles = ["index.html", "version.json"];
for (const file of requiredFiles) {
  const src = path.join(rootDir, file);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing required public file: ${file}`);
  }
  fs.copyFileSync(src, path.join(siteDir, file));
}

// Optional public static files
const optionalFiles = ["favicon.ico", "manifest.json", "robots.txt", "sw.js"];
for (const file of optionalFiles) {
  const src = path.join(rootDir, file);
  if (fs.existsSync(src) && fs.statSync(src).isFile()) {
    fs.copyFileSync(src, path.join(siteDir, file));
  }
}

// Optional public asset directories
const optionalDirs = ["assets", "icons", "images"];
for (const dir of optionalDirs) {
  const src = path.join(rootDir, dir);
  if (fs.existsSync(src) && fs.statSync(src).isDirectory()) {
    fs.cpSync(src, path.join(siteDir, dir), { recursive: true });
  }
}

// Fail-closed security verification: ensure zero backend/scripts/config files are staged
const forbidden = [
  "backend",
  "scripts",
  "backups",
  "database.rules.json",
  "firebase.json",
  ".firebaserc",
  ".clasp.json",
  ".github",
  "CHANGELOG.md"
];
for (const entry of forbidden) {
  const target = path.join(siteDir, entry);
  if (fs.existsSync(target)) {
    throw new Error(`SECURITY ERROR: Forbidden entry staged in _site: ${entry}`);
  }
}

const staged = fs.readdirSync(siteDir).sort();
console.log(`Staged public-only _site/ (${staged.length} entries): ${staged.join(", ")}`);
