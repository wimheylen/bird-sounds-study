import { parse } from 'node-html-parser';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export function parseCloudbirderHtml(html) {
  const root = parse(html);
  const birds = [];

  for (const row of root.querySelectorAll('tr')) {
    const cells = row.querySelectorAll('td');
    if (cells.length < 4) continue;

    const observations = parseInt(cells[0].textContent.trim(), 10);
    if (isNaN(observations)) continue;

    const endemic = cells[1].textContent.trim().includes('E');

    const nameLink = cells[2].querySelector('a');
    if (!nameLink) continue;
    const commonName = nameLink.textContent.trim();

    const sciEl = cells[3].querySelector('i, em') ?? cells[3];
    const scientificName = sciEl.textContent.trim();

    if (!commonName || !scientificName) continue;

    birds.push({ commonName, scientificName, observations, endemic });
  }

  return birds;
}

export function applyFilters(birds, { exclude, forceInclude }) {
  const excludeSet = new Set(exclude);
  const forceSet = new Set(forceInclude);
  return birds.filter(b => forceSet.has(b.commonName) || !excludeSet.has(b.commonName));
}

async function main() {
  const config = JSON.parse(await readFile('config.json', 'utf8'));
  const { sourceUrl, maxRecordingsPerSpecies = 3, apiKey = '', preferCountry = '', exclude = [], forceInclude = [] } = config;

  console.log(`Fetching ${sourceUrl}…`);
  const res = await fetch(sourceUrl);
  if (!res.ok) {
    console.error(`Failed to fetch ${sourceUrl}: HTTP ${res.status}`);
    process.exit(1);
  }
  const html = await res.text();

  const birds = parseCloudbirderHtml(html);
  console.log(`Parsed ${birds.length} species from cloudbirders.com`);

  const filtered = applyFilters(birds, { exclude, forceInclude });
  console.log(`After filters: ${filtered.length} species`);

  await mkdir('public', { recursive: true });
  const output = { maxRecordingsPerSpecies, apiKey, preferCountry, birds: filtered };
  await writeFile('public/birds.json', JSON.stringify(output, null, 2));
  console.log(`✓ Wrote public/birds.json`);
}

// Only run when executed directly (node build.js), not when imported by tests
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch(err => {
    console.error(err.message ?? err);
    process.exit(1);
  });
}
