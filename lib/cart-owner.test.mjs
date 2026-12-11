// Run with: node --test lib/cart-owner.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cartOwnership } from './cart-owner.ts';

test('a cart stays with the visitor who saved it', () => {
  assert.equal(cartOwnership('', ''), 'keep');
  assert.equal(cartOwnership(undefined, ''), 'keep');
  assert.equal(cartOwnership('in.a', 'in.a'), 'keep');
});

test("a guest's cart carries into the account they sign in to", () => {
  assert.equal(cartOwnership('', 'in.a'), 'adopt');
  assert.equal(cartOwnership(undefined, 'in.a'), 'adopt');
  assert.equal(cartOwnership('out.a', 'in.b'), 'adopt');
});

test("customer A's cart is not shown after A signs out", () => {
  assert.equal(cartOwnership('in.a', 'out.b'), 'clear');
});

test("customer B never receives customer A's cart, even if A's session just lapsed", () => {
  assert.equal(cartOwnership('in.a', 'in.b'), 'clear');
});

test('carts from before the marker existed are cleared once an account has been used', () => {
  assert.equal(cartOwnership(undefined, 'out.a'), 'clear');
  assert.equal(cartOwnership(undefined, '6f1c0d1e-legacy-marker'), 'clear');
});
