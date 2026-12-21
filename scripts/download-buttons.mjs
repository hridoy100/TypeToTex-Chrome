// Writes the README download button (docs/download/extension.svg) for the version in package.json.
// Run with `npm run buttons` after bumping the version.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const version = JSON.parse(readFileSync(new URL("../package.json", import.meta.url))).version;
const out = new URL("../docs/download/", import.meta.url);
mkdirSync(out, { recursive: true });

const globe = `<g fill="none" stroke="#FFFFFF" stroke-width="2"><circle cx="12" cy="12" r="10.5"/><path d="M1.5 12h21M12 1.5c3 3.2 4.5 6.7 4.5 10.5S15 19.3 12 22.5C9 19.3 7.5 15.8 7.5 12S9 4.7 12 1.5z"/></g>`;

const buttons = [{ file: "extension", from: "#EF4444", to: "#991B1B", icon: globe, os: "Browser", note: "Extension" }];

const W = 660, H = 72, PAD = 7; // PAD: transparent space so stacked buttons do not touch
const font = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Helvetica, Arial, sans-serif";

for (const b of buttons) {
  const right = [b.note, version].filter(Boolean).join(" · ");
  const label = `Download TypeToTeX for ${b.os}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H + 2 * PAD}" viewBox="0 -${PAD} ${W} ${H + 2 * PAD}" role="img" aria-label="${label} (${right})">
  <title>${label} (${right})</title>
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${b.from}"/><stop offset="1" stop-color="${b.to}"/></linearGradient></defs>
  <rect width="${W}" height="${H}" rx="16" fill="url(#g)"/>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="15.5" fill="none" stroke="#FFFFFF" stroke-opacity="0.18"/>
  <g transform="translate(28 ${(H - 26) / 2}) scale(1.0833)" fill="#FFFFFF">${b.icon}</g>
  <text x="76" y="${H / 2}" dominant-baseline="central" font-family="${font}" font-size="22" font-weight="600" fill="#FFFFFF">${label}</text>
  <text x="${W - 28}" y="${H / 2}" dominant-baseline="central" text-anchor="end" font-family="${font}" font-size="19" font-weight="500" fill="#FFFFFF" fill-opacity="0.72">${right}</text>
</svg>
`;
  writeFileSync(new URL(`${b.file}.svg`, out), svg);
}
console.log(`Wrote ${buttons.length} download button(s) for ${version}`);
