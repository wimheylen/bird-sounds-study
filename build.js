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
