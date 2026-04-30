import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCloudbirderHtml, applyFilters } from '../build.js';

test('parseCloudbirderHtml extracts all bird fields from table rows', () => {
  const html = `
    <table>
      <tr>
        <td>8</td><td></td>
        <td><a href="birds/andtin1.html">Andean Tinamou</a></td>
        <td><i>Nothoprocta pentlandii</i></td>
        <td></td><td></td>
      </tr>
      <tr>
        <td>151</td><td>E</td>
        <td><a href="birds/whwgua1.html">White-winged Guan</a></td>
        <td><i>Penelope albipennis</i></td>
        <td></td><td></td>
      </tr>
    </table>
  `;

  const birds = parseCloudbirderHtml(html);

  assert.equal(birds.length, 2);
  assert.deepEqual(birds[0], {
    commonName: 'Andean Tinamou',
    scientificName: 'Nothoprocta pentlandii',
    observations: 8,
    endemic: false,
  });
  assert.deepEqual(birds[1], {
    commonName: 'White-winged Guan',
    scientificName: 'Penelope albipennis',
    observations: 151,
    endemic: true,
  });
});

test('parseCloudbirderHtml skips rows without a numeric observation count', () => {
  const html = `
    <table>
      <tr><th>Count</th><th>Flag</th><th>Name</th><th>Scientific</th><th></th><th></th></tr>
      <tr>
        <td>8</td><td></td>
        <td><a href="birds/andtin1.html">Andean Tinamou</a></td>
        <td><i>Nothoprocta pentlandii</i></td>
        <td></td><td></td>
      </tr>
    </table>
  `;

  const birds = parseCloudbirderHtml(html);
  assert.equal(birds.length, 1);
});

test('parseCloudbirderHtml handles plain text scientific name (no italic tag)', () => {
  const html = `
    <table>
      <tr>
        <td>10</td><td></td>
        <td><a href="birds/foo.html">Some Bird</a></td>
        <td>Genus species</td>
        <td></td><td></td>
      </tr>
    </table>
  `;

  const birds = parseCloudbirderHtml(html);
  assert.equal(birds.length, 1);
  assert.equal(birds[0].scientificName, 'Genus species');
});

const SAMPLE_BIRDS = [
  { commonName: 'Andean Tinamou', scientificName: 'Nothoprocta pentlandii', observations: 8, endemic: false },
  { commonName: 'Black Vulture', scientificName: 'Coragyps atratus', observations: 1871, endemic: false },
  { commonName: 'White-winged Guan', scientificName: 'Penelope albipennis', observations: 151, endemic: true },
];

test('applyFilters removes excluded species', () => {
  const result = applyFilters(SAMPLE_BIRDS, { exclude: ['Black Vulture'], forceInclude: [] });
  assert.equal(result.length, 2);
  assert.ok(!result.some(b => b.commonName === 'Black Vulture'));
});

test('applyFilters forceInclude overrides exclude', () => {
  const result = applyFilters(SAMPLE_BIRDS, {
    exclude: ['Andean Tinamou'],
    forceInclude: ['Andean Tinamou'],
  });
  assert.equal(result.length, 3);
  assert.ok(result.some(b => b.commonName === 'Andean Tinamou'));
});

test('applyFilters with empty config returns all birds', () => {
  const result = applyFilters(SAMPLE_BIRDS, { exclude: [], forceInclude: [] });
  assert.equal(result.length, 3);
});

test('applyFilters exclude is case-sensitive', () => {
  const result = applyFilters(SAMPLE_BIRDS, { exclude: ['black vulture'], forceInclude: [] });
  assert.equal(result.length, 3); // 'black vulture' !== 'Black Vulture', nothing excluded
});
