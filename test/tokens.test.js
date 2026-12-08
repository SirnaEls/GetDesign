import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flatten, resolveAliases, cssVarName, tokensToVars } from '../lib/tokens.js';
import { extractHtml } from '../lib/models.js';

test('aplatit et résout les alias', () => {
  const t = { color: { accent: { $value: '#f00' }, focus: { $value: '{color.accent}' } } };
  assert.deepEqual(resolveAliases(flatten(t)), { 'color.accent': '#f00', 'color.focus': '#f00' });
});
test('noms de variables alignés sur Tailwind v4', () => {
  assert.equal(cssVarName('color.surface-2'), '--color-surface-2');
  assert.equal(cssVarName('fontSize.2xl'), '--text-2xl');
  assert.equal(cssVarName('space.4'), '--spacing-4');
  assert.equal(cssVarName('letterSpacing.tight'), '--tracking-tight');
});
test('les alias deviennent des var() en CSS', () => {
  const v = tokensToVars({ color: { a: { $value: '#000' }, b: { $value: '{color.a}' } } });
  assert.equal(v[1][1], 'var(--color-a)');
  assert.equal(v[1][3], '#000');
});
test('alias inconnu → erreur claire', () => {
  assert.throws(() => resolveAliases({ 'color.x': '{color.nope}' }), /Alias inconnu/);
});
test('extrait le HTML d\'une réponse de modèle', () => {
  assert.equal(extractHtml('Voici :\n```html\n<!doctype html><p>x</p>\n```\nNotes'), '<!doctype html><p>x</p>');
  assert.equal(extractHtml('blabla <!DOCTYPE html><html></html>'), '<!DOCTYPE html><html></html>');
});
