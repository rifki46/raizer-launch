# Raizer Launch

Token launchpad on **GIWA Sepolia** (chain ID 91342), built with `@ammora-protocol/sdk@0.4.4` (exact) + viem + React/Vite.

Features: wallet connect (auto switch/add GIWA Sepolia), token creation via Ammora LaunchFactory (`buildCreateLaunch`), bonding-curve buy/sell with on-chain quote (`quoteExactInput`), slippage/min-out, transaction preview (to/value/calldata) before wallet signature, and graduation view (status, quote reserve vs migration threshold, canonical pool).

Owner/partner fee target: **1.5% (150 bps)**, defined in the registered Launch Config (partner/creator split) per the Ammora launchpad guide. Register the Config once with the operator wallet, then use its Config ID in the app for every launch.

```bash
npm install
npm run build
npm run dev
```

Testnet only. Get test ETH from https://faucet.giwa.io. Docs: https://docs.ammora.org/guides/launchpad
