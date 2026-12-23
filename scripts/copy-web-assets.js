const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const webDir = path.join(root, "www");
const webAssets = ["index.html", "styles.css", "app.js", "manifest.json"];

fs.mkdirSync(webDir, { recursive: true });

for (const asset of webAssets) {
  fs.copyFileSync(path.join(root, asset), path.join(webDir, asset));
}
