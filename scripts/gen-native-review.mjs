// Regenerates NATIVE_REVIEW.md from web/js/i18n.js so every Telugu string is listed for review.
import { writeFileSync } from "node:fs";
import { STRINGS } from "../web/js/i18n.js";

const esc = (s) => s.replace(/\|/g, "\|");
const rows = Object.entries(STRINGS.te).map(
  ([key, text]) => `| web/js/i18n.js | \`${key}\` | ${esc(text)} | ${esc(STRINGS.en[key])} | needs native-speaker review |`,
);
const md = `# Native-speaker review: Telugu strings

Every Telugu string in pelliverse is listed below. They were written by a non-native author (AI-assisted) and
**all have the status "needs native-speaker review"** before real use. Check grammar, tone (respectful
"garu" forms suit elders), spelling, and that the meaning matches the English column.

The only file with Telugu text is \`web/js/i18n.js\` (the \`te\` dictionary); \`index.html\` and the database seed
contain none (a test enforces this for \`index.html\`). This file is generated: run \`npm run native-review\` after editing strings.
There is no Hindi or Tamil text in the project.

Total strings: ${rows.length}

| File | Key | Telugu text | Intended English meaning | Status |
|---|---|---|---|---|
${rows.join("\n")}
`;
writeFileSync(new URL("../NATIVE_REVIEW.md", import.meta.url), md, "utf8");
console.log(`NATIVE_REVIEW.md written with ${rows.length} strings`);
