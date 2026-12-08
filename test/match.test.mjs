import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { parsePriceList, parsePriceRows } from '../shared/pricelist.mjs';
import { matchListing, productFeatures } from '../shared/match.mjs';

const products = parsePriceList(readFileSync(new URL('./fixtures/pricelist-sample.txt', import.meta.url), 'utf8'));
const m = t => matchListing(t, products);

test('ανάγνωση τιμοκαταλόγου', () => {
  assert.equal(products.length, 27);
  const rookie = products.find(p => p.code === '151521');
  assert.equal(rookie.retailCents, 18400);
  assert.equal(rookie.name, 'ROOKIE 16”');
  assert.equal(products.find(p => p.code === '151372').wheel, '28');
  assert.equal(products.find(p => p.code === '151525').wheel, '29');
  assert.equal(products.find(p => p.code === '151666').orientUrl, null);
  assert.ok(products.every(p => !('wholesale' in p)));
});

test('ολόκληρος ο πραγματικός τιμοκατάλογος (μόνο τοπικά)', { skip: !existsSync(process.env.PRICELIST_TXT || '/nonexistent') }, () => {
  const all = parsePriceList(readFileSync(process.env.PRICELIST_TXT, 'utf8'));
  assert.equal(all.length, 116);
  for (const p of all) assert.ok(productFeatures(p).model.length > 0, p.name);
});

test('features', () => {
  const f = productFeatures(products.find(p => p.code === '151652'));
  assert.deepEqual(f, { model: ['snake'], variant: ['pro'], wheel: '26', gender: null, speeds: 21 });
  assert.deepEqual(productFeatures(products.find(p => p.code === '151614')).model, ['city', 'classic']);
});

test('κωδικός Orient στον τίτλο', () => {
  assert.deepEqual([m('Ποδήλατο 20" Terry Ροζ Φτερά Καλάθι BMX (151368)').code, m('Ποδήλατο 20" Terry (151368)').status], ['151368', 'auto']);
});

test('παρόμοια μοντέλα δεν μπερδεύονται', () => {
  assert.equal(m('ΠΟΔΗΛΑΤΟ ORIENT SNAKE 26" (21SP) ΓΚΡΙ').code, '151410');
  assert.equal(m('ΠΟΔΗΛΑΤΟ ORIENT SNAKE 26" (21SP) ΓΚΡΙ').status, 'auto');
  assert.equal(m('Orient Snake Pro 26 21sp').code, '151652');
  assert.equal(m('Orient BRO 24″ 7sp.').code, '151639');
  assert.equal(m('Orient BRO 24″ 7sp.').status, 'auto');
  assert.equal(m('Orient Hunter 26 7sp').code, '151627');
  assert.equal(m('Orient Boost III 29 21sp').code, '151454');
  assert.equal(m('Orient Boost 29er υδραυλικά δισκόφρενα').code, '151525');
  assert.equal(m('Orient Volta γυναικείο 28" 21 ταχύτητες').code, '151374');
  assert.equal(m('ΠΟΔΗΛΑΤΟ ORIENT VITA 28" MAN ΓΚΡΙ').code, '151370');
  assert.equal(m('Orient City Classic 26 lady 1sp').code, '151612');
  assert.equal(m('Orient Excel 24 αγορίστικο').code, '151217');
  assert.equal(m('Orient Centro 1.0 ηλεκτρικό').code, '151624');
  assert.equal(m('Orient S400 26').code, '151224');
  assert.equal(m('Orient Fat Boy 1.0 20" ηλεκτρικό').code, '151669');
  assert.equal(m('Orient Boost 29 ΑΛΟΥΜΙΝΙΟΥ 21sp').code, '151525');
  assert.equal(m('ORIENT BOOST lll 29″ 21sp.').code, '151454');
  assert.equal(m('Orient X-Trail 20 Freestyle bmx Black').code, '151420');
});

test('ελλιπής τίτλος → προς έλεγχο', () => {
  assert.equal(m('Orient Snake').status, 'pending');
  assert.equal(m('Orient Hunter').status, 'pending');
  assert.equal(m('Orient Volta 21sp').status, 'pending'); // λείπουν μέγεθος και φύλο
});

test('μόνο ένα στοιχείο λείπει και το μοντέλο είναι μοναδικό → αυτόματα', () => {
  assert.deepEqual([m('ORIENT CENTRO 7sp. (middle motor)').code, m('ORIENT CENTRO 7sp. (middle motor)').status], ['151618', 'auto']);
  assert.equal(m('ORIENT FAT BOY 20" (rear motor)').status, 'auto');
});

test('ισοβαθμία boy/girl με ίδια τιμή → αυτόματα, με διαφορετική τιμή → προς έλεγχο', () => {
  const ps = [
    { code: '151313', name: 'COMFORT 24” boy 21sp.', retailCents: 18200 }, { code: '151314', name: 'COMFORT 24” girl 21sp.', retailCents: 18200 },
    { code: '151219', name: 'MATRIX 26” man 21sp.', retailCents: 22600 }, { code: '151220', name: 'MATRIX 26” lady 21sp.', retailCents: 22300 },
  ];
  assert.equal(matchListing("ORIENT COMFORT 24'' ΜΩΒ", ps).status, 'auto');
  assert.equal(matchListing("ORIENT MATRIX ΜΑΥΡΟ ΡΟΖ 26''", ps).status, 'pending');
});

test('άσχετα προϊόντα → none', () => {
  assert.equal(m('Κράνος Orient παιδικό').status, 'none');
  assert.equal(m('Orient Snake 26 Pro 24"').status, 'none'); // συγκρουόμενα μεγέθη/παραλλαγές
});

test('γραμμές από Excel', () => {
  const rows = [['Κωδικός', 'Περιγραφή', 'Χονδρική', 'Προτ.Λιανική'], ['151521', 'ROOKIE 16”', '106', '184'], ['', 'KIDS', '', '']];
  assert.deepEqual(parsePriceRows(rows), [{ code: '151521', name: 'ROOKIE 16”', category: '', wheel: null, retailCents: 18400, orientUrl: null }]);
});
