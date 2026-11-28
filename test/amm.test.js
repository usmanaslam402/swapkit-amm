import test from 'node:test';
import assert from 'node:assert/strict';
import { Pool, Router } from '../src/amm.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} !~ ${b}`);

function pool(a = 'ETH', b = 'USDC', ra = 100, rb = 200_000, fee = 30) {
  const p = new Pool(a, b, fee);
  p.addLiquidity('lp', ra, rb);
  return p;
}

test('swap output follows the constant-product formula with fee', () => {
  const p = pool();
  const out = p.getAmountOut('ETH', 1);
  near(out, (1 * 0.997 * 200_000) / (100 + 1 * 0.997));
});

test('k never decreases after a swap (fees accumulate)', () => {
  const p = pool();
  const k0 = p.k();
  p.swap('ETH', 5);
  p.swap('USDC', 4000);
  assert.ok(p.k() >= k0);
});

test('price impact grows with trade size', () => {
  const p = pool();
  assert.ok(p.priceImpact('ETH', 10) > p.priceImpact('ETH', 1));
});

test('minOut protects against slippage', () => {
  const p = pool();
  assert.throws(() => p.swap('ETH', 10, 1e9), /slippage/);
});

test('add then remove all liquidity returns the deposit when no swaps happened', () => {
  const p = new Pool('A', 'B');
  p.addLiquidity('x', 100, 400);
  const out = p.removeLiquidity('x', p.shares.get('x'));
  near(out.A, 100);
  near(out.B, 400);
});

test('liquidity must match the pool ratio', () => {
  const p = pool();
  assert.throws(() => p.addLiquidity('y', 10, 5), /ratio/);
});

test('liquidity providers earn fees from swaps', () => {
  const p = new Pool('A', 'B');
  p.addLiquidity('lp', 1000, 1000);
  for (let i = 0; i < 20; i++) { p.swap('A', 50); p.swap('B', 50); }
  const out = p.removeLiquidity('lp', p.shares.get('lp'));
  assert.ok(out.A * out.B > 1000 * 1000);
});

test('router finds a two-hop route and executes it', () => {
  const r = new Router();
  r.addPool(pool('ETH', 'USDC'));
  r.addPool(pool('USDC', 'DAI', 100_000, 100_000));
  const route = r.findRoute('ETH', 'DAI', 1);
  assert.equal(route.path.length, 2);
  const { amountOut, hops } = r.swap('ETH', 'DAI', 1);
  assert.deepEqual(hops, ['ETH>USDC', 'USDC>DAI']);
  assert.ok(amountOut > 1900 && amountOut < 2000);
});

test('router picks the better of two routes', () => {
  const r = new Router();
  r.addPool(pool('A', 'B', 1000, 1000));
  r.addPool(pool('A', 'B', 1000, 2000));
  const route = r.findRoute('A', 'B', 10);
  assert.ok(route.amountOut > 19);
});

test('no route throws', () => {
  const r = new Router();
  r.addPool(pool('A', 'B', 10, 10));
  assert.throws(() => r.swap('A', 'Z', 1), /no route/);
});
