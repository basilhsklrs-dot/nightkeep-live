import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePriceToCents, formatEuro } from '../shared/price.mjs';

test('ελληνική μορφή με χιλιάδες και δεκαδικά', () => {
  assert.equal(parsePriceToCents('1.554,00 €'), 155400);
  assert.equal(parsePriceToCents('1.554,00&nbsp;'), 155400);
});
test('τελεία ως δεκαδικό (e-shop.gr, WooCommerce)', () => {
  assert.equal(parsePriceToCents(' 214.00&nbsp;&euro;'), 21400);
  assert.equal(parsePriceToCents('265.00€'), 26500);
});
test('χωρίς δεκαδικά', () => {
  assert.equal(parsePriceToCents('1825,00€'), 182500);
  assert.equal(parsePriceToCents('184€'), 18400);
  assert.equal(parsePriceToCents('1.758'), 175800);
  assert.equal(parsePriceToCents('1554'), 155400);
});
test('ένα δεκαδικό ψηφίο και αριθμοί', () => {
  assert.equal(parsePriceToCents('183,9 €'), 18390);
  assert.equal(parsePriceToCents(183.99), 18399);
  assert.equal(parsePriceToCents('183.99'), 18399);
});
test('μη έγκυρα', () => {
  assert.equal(parsePriceToCents(''), null);
  assert.equal(parsePriceToCents('Κατόπιν παραγγελίας'), null);
  assert.equal(parsePriceToCents(null), null);
});
test('formatEuro', () => {
  assert.equal(formatEuro(155400), '1.554,00 €');
  assert.equal(formatEuro(1), '0,01 €');
});

test('χιλιάδες με κενό', () => {
  assert.equal(parsePriceToCents(' 4 499,00 € '), 449900);
  assert.equal(parsePriceToCents('1 554 €'), 155400);
  assert.equal(parsePriceToCents('349,00 €'), 34900);
});
