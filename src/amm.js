// Constant-product AMM (x * y = k) with fees, LP shares and a router for multi-hop swaps.

export class Pool {
  constructor(tokenA, tokenB, feeBps = 30) {
    if (tokenA === tokenB) throw new Error('tokens must differ');
    this.tokens = [tokenA, tokenB];
    this.feeBps = feeBps;
    this.reserve = { [tokenA]: 0, [tokenB]: 0 };
    this.totalShares = 0;
    this.shares = new Map();
  }

  other(token) {
    const [a, b] = this.tokens;
    if (token === a) return b;
    if (token === b) return a;
    throw new Error(`token ${token} not in pool`);
  }

  // Output amount for an exact input, after the fee on the input side.
  getAmountOut(tokenIn, amountIn) {
    if (!(amountIn > 0)) throw new Error('amountIn must be positive');
    const out = this.other(tokenIn);
    const rin = this.reserve[tokenIn], rout = this.reserve[out];
    if (rin <= 0 || rout <= 0) throw new Error('pool has no liquidity');
    const inWithFee = amountIn * (10000 - this.feeBps);
    return (inWithFee * rout) / (rin * 10000 + inWithFee);
  }

  priceImpact(tokenIn, amountIn) {
    const out = this.other(tokenIn);
    const spot = this.reserve[out] / this.reserve[tokenIn];
    const exec = this.getAmountOut(tokenIn, amountIn) / amountIn;
    return 1 - exec / spot;
  }

  addLiquidity(provider, amountA, amountB) {
    const [a, b] = this.tokens;
    let minted;
    if (this.totalShares === 0) {
      minted = Math.sqrt(amountA * amountB);
    } else {
      const ra = this.reserve[a], rb = this.reserve[b];
      if (Math.abs(amountA / ra - amountB / rb) > 1e-9) {
        throw new Error('liquidity must match the pool ratio');
      }
      minted = (amountA / ra) * this.totalShares;
    }
    if (!(minted > 0)) throw new Error('amounts must be positive');
    this.reserve[a] += amountA;
    this.reserve[b] += amountB;
    this.totalShares += minted;
    this.shares.set(provider, (this.shares.get(provider) ?? 0) + minted);
    return minted;
  }

  removeLiquidity(provider, shares) {
    const owned = this.shares.get(provider) ?? 0;
    if (!(shares > 0) || shares > owned + 1e-12) throw new Error('insufficient shares');
    const frac = shares / this.totalShares;
    const [a, b] = this.tokens;
    const out = { [a]: this.reserve[a] * frac, [b]: this.reserve[b] * frac };
    this.reserve[a] -= out[a];
    this.reserve[b] -= out[b];
    this.totalShares -= shares;
    this.shares.set(provider, owned - shares);
    return out;
  }

  swap(tokenIn, amountIn, minOut = 0) {
    const out = this.other(tokenIn);
    const amountOut = this.getAmountOut(tokenIn, amountIn);
    if (amountOut < minOut) throw new Error('slippage: output below minimum');
    this.reserve[tokenIn] += amountIn;
    this.reserve[out] -= amountOut;
    return amountOut;
  }

  k() { return this.reserve[this.tokens[0]] * this.reserve[this.tokens[1]]; }
}

export class Router {
  constructor() { this.pools = []; }

  addPool(pool) { this.pools.push(pool); return pool; }

  // Breadth-first search for the shortest token path, then pick the best-output route among them.
  findRoute(from, to, amountIn, maxHops = 3) {
    let best = null;
    const walk = (token, path, amount, visited) => {
      if (token === to && path.length > 0) {
        if (!best || amount > best.amountOut) best = { path: [...path], amountOut: amount };
        return;
      }
      if (path.length >= maxHops) return;
      for (const pool of this.pools) {
        if (!pool.tokens.includes(token)) continue;
        const next = pool.other(token);
        if (visited.has(next) && next !== to) continue;
        let out;
        try { out = pool.getAmountOut(token, amount); } catch { continue; }
        visited.add(next);
        path.push({ pool, tokenIn: token, tokenOut: next });
        walk(next, path, out, visited);
        path.pop();
        visited.delete(next);
      }
    };
    walk(from, [], amountIn, new Set([from]));
    return best;
  }

  swap(from, to, amountIn, minOut = 0) {
    const route = this.findRoute(from, to, amountIn);
    if (!route) throw new Error('no route');
    if (route.amountOut < minOut) throw new Error('slippage: output below minimum');
    let amount = amountIn;
    for (const hop of route.path) amount = hop.pool.swap(hop.tokenIn, amount);
    return { amountOut: amount, hops: route.path.map((h) => `${h.tokenIn}>${h.tokenOut}`) };
  }
}
