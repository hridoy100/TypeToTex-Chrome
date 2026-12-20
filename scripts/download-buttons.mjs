// Writes the README download button (docs/download/chrome.svg) for the version in package.json.
// Run with `npm run buttons` after bumping the version. Chrome mark from Simple Icons (CC0).
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const version = JSON.parse(readFileSync(new URL("../package.json", import.meta.url))).version;
const out = new URL("../docs/download/", import.meta.url);
mkdirSync(out, { recursive: true });

const chrome = `<path d="M12 0C8.21 0 4.831 1.757 2.632 4.501l3.953 6.848A5.454 5.454 0 0 1 12 6.545h10.691A12 12 0 0 0 12 0zM1.931 5.47A11.943 11.943 0 0 0 0 12c0 6.012 4.42 10.991 10.189 11.864l3.953-6.847a5.45 5.45 0 0 1-6.865-2.29zm13.342 2.166a5.446 5.446 0 0 1 1.45 7.09l.002.001h-.002l-5.344 9.257c.206.01.413.016.621.016 6.627 0 12-5.373 12-12 0-1.54-.29-3.011-.818-4.364zM12 16.364a4.364 4.364 0 1 1 0-8.728 4.364 4.364 0 0 1 0 8.728Z"/>`;

const buttons = [{ file: "chrome", from: "#EF4444", to: "#991B1B", icon: chrome, os: "Chrome", note: "Extension" }];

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
