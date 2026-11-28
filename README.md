# swapkit-amm

A constant-product automated market maker in plain JavaScript, with a small browser demo.

It covers the parts of a DEX that are easy to get subtly wrong: fee handling, liquidity shares, slippage limits and choosing a route across several pools.

## What's in it

`Pool` holds two reserves and keeps `x * y = k` after every swap. The fee is taken from the input amount, so `k` grows slightly with each trade and liquidity providers earn that growth when they withdraw. The first deposit mints shares equal to the geometric mean of the two amounts, and later deposits must match the pool ratio.

`Router` searches up to three hops across a set of pools and executes the route that gives the best output. Both `Pool.swap` and `Router.swap` accept a minimum output and refuse to trade below it.

## Run it

```
npm test
```

For the demo, serve the folder with any static server (the page loads an ES module) and open `index.html`:

```
python3 -m http.server 8000
```

## Notes

Amounts are floating-point numbers, which keeps the code readable but isn't how a production contract would do it. Real deployments use integer math in the token's smallest unit.

## License

MIT
