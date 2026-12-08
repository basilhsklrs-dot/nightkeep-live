import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeHtml, looksBlocked } from '../scanner/fetch.mjs';

test('windows-1253 από meta', () => {
  // "ΠΟΔΗΛΑΤΟ" σε windows-1253
  const bytes = new Uint8Array([...Buffer.from('<meta charset="windows-1253"><h2>'), 0xD0, 0xCF, 0xC4, 0xC7, 0xCB, 0xC1, 0xD4, 0xCF, ...Buffer.from('</h2>')]);
  assert.match(decodeHtml(bytes, 'text/html'), /ΠΟΔΗΛΑΤΟ/);
});
test('charset από header', () => {
  const bytes = new Uint8Array([0xD0, 0xCF]);
  assert.equal(decodeHtml(bytes, 'text/html; charset=windows-1253'), 'ΠΟ');
});
test('μπλοκάρισμα', () => {
  assert.equal(looksBlocked(403, ''), true);
  assert.equal(looksBlocked(200, '<title>Έλεγχος ασφαλείας — BestPrice.gr</title>'), true);
  assert.equal(looksBlocked(200, '<html>κανονική σελίδα</html>'), false);
});
