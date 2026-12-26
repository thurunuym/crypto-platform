# Trade Desk

Plan, size and review USDT perpetual trades. It uses public market data only: no API keys, and it cannot place orders.

```
npm install
npm run dev        # http://localhost:3000
npm test           # risk maths, journal and news parsing
npm run typecheck
npm run build
```

## How the numbers work

- **Liquidation**: the price where margin plus unrealised PnL equals maintenance margin plus the closing fee, using Bybit's live risk tiers. It assumes isolated margin and ignores funding. Always compare it with your exchange's own figure.
- **Risk sizing**: sized so that if every entry fills and the stop hits, the loss including fees equals your chosen risk. Slippage is not included.
- **Highest safe leverage**: the highest whole-number leverage where, after every fill, liquidation is past the stop by at least a quarter of the distance from average entry to stop.

## Data

Prices, candles, funding and risk tiers come from Bybit. Sentiment comes from alternative.me. News comes from the RSS feeds listed in `app/api/news/route.ts`.
Settings and trades are stored in the browser's localStorage. Use Settings > Export to back them up.
