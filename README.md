# Exit Plan

**Your bag priced at what you can actually get, and an exit you sign once and your phone sends when the pool starts to drain.**

Exit Plan is a native Android app for the Solana Seeker. It reads any Solana wallet, prices every long-tail token twice (paper value from Coingecko onchain prices, and the USDC a full exit would really pay), tells you which exits are closing, and lets you arm a pre-signed exit: a durable-nonce swap you sign once with your wallet, that the phone keeps and broadcasts when Coingecko data crosses your trigger.

Built for the Superteam x Coingecko "Long Tail" hackathon, Seeker Mobile Apps track. All code in this repository was written from 1 December 2026 onwards, starting from the official `expo-web3js-wallet` template (`npx solana-mobile@latest create`).

- APK: https://github.com/emilhuseyn/exit-plan/releases/latest/download/exit-plan.apk
- Demo video (3 min): `<video link>`
- Coingecko proxy: https://exit-plan-proxy.vercel.app

| Your bag, for real | Why the door is closing | Arm a pre-signed exit | Devnet rehearsal |
|---|---|---|---|
| ![Bag](shots/1-bag.png) | ![Token report](shots/2-token.png) | ![Arm](shots/3-arm.png) | ![Settings](shots/4-settings.png) |

## Why a phone

A rug pull or a liquidity drain takes minutes. Desktop dashboards only help if you are looking at them. Exit Plan lives where you are: it keeps the signed exit in the phone's storage, checks Coingecko every 30 s while open and about every 15 minutes in the background (Android WorkManager), raises a max-priority alarm, and can send the exit without opening the wallet again. The wallet stays in control: every exit is a transaction you signed, with a minimum output you chose.

## What it does

1. **Your bag, for real.** Connect with Mobile Wallet Adapter, paste or scan (camera QR) any address, or open the demo bag ($1,000 in each of today's 10 trending Solana tokens from Coingecko trending pools, priced and exit-quoted live). Every token gets two numbers: paper value (`balance x Coingecko price`) and the USDC a full exit returns now (a Jupiter quote for the whole position). The gap is the money that exists only on the chart. Tokens are sorted by dollars lost.
2. **Exit door verdict per token** (open / narrowing / closing), with the reasons: price impact of your own exit, your position as a share of pool reserves, liquidity removed in the last 24 h, sell/buy pressure in recent trades, top-10 holder concentration, live mint authority. Plus a "safe size": what you can sell for about 1% impact.
3. **Watch** a token: alarms when reserves or price fall past your thresholds, or when liquidity is pulled.
4. **Arm a pre-signed exit.** Choose how much (25/50/100%), the trigger (price falls to X, or the token's pool reserves fall to Y), and a floor (the least USDC you accept). Two wallet prompts:
   - prompt 1 creates a nonce account for this plan, derived from your address with `createAccountWithSeed` (no new keypair, no seed phrase anywhere);
   - prompt 2 signs the exit swap. Its blockhash is the nonce, so the signature never expires. The floor is written into the swap as its minimum output.
5. **The guard fires it.** When the trigger hits, the phone simulates the signed transaction and sends it. If the pool has drained below your floor, the swap fails instead of dumping into an empty pool. No server or bot ever holds your key or your signed transaction.
6. **Cancel any time.** Withdrawing the nonce account closes it, which voids the signature and returns the rent.

Devnet rehearsal: switch Settings to Devnet and the same nonce flow runs on devnet with a memo instead of the swap (Jupiter has no devnet), so judges can test arm, fire and cancel with the Fake Wallet and free devnet SOL. Prices and triggers are still live mainnet Coingecko data.

## How Coingecko API is used

All calls go through a small Vercel function (`proxy/`) that holds the key; the APK contains no key. Every screen that shows Coingecko data carries "Data by Coingecko API", linked per the attribution guide.

| Endpoint | Used for |
|---|---|
| `/onchain/wallets/{address}/balances` | every token in the wallet (RPC fallback if unavailable) |
| `/onchain/networks/solana/tokens/multi/{mints}?include=top_pools` | price, reserves, volume, market cap and top pools for up to 30 tokens per call |
| `/onchain/networks/solana/tokens/{mint}/info` | GT score, mint and freeze authority, holder count, top-10 share |
| `/onchain/networks/solana/pools/{pool}/trades` | recent buys vs sells in the main pool |
| `/onchain/networks/solana/pools/{pool}/liquidity_events` | liquidity added and removed per pool, the rug-pull signal and a guard trigger |
| `/onchain/networks/solana/tokens/{mint}/top_holders` | who holds the supply |
| `/onchain/networks/solana/trending_pools` | the demo bag: today's trending Solana tokens |

The guard uses the same `tokens/multi` and `liquidity_events` data for triggers. Without a key the proxy serves the keyless GeckoTerminal API (same Coingecko onchain data) and returns 503 for Analyst-only endpoints; the app then says which data needs the Analyst plan instead of failing.

## How Solana Mobile is used

- **Mobile Wallet Adapter** (`@wallet-ui/react-native-web3js`): connect / sign in, `signAndSendTransactions` for the nonce account, "Exit now" swaps and cancels, and `signTransactions` (sign without sending) for the armed exit. Works with any MWA wallet, including the Seeker's built-in wallet and the Fake Wallet.
- **Durable nonces** (`SystemProgram.nonceInitialize / nonceAdvance / nonceWithdraw`), versioned transactions with Jupiter lookup tables, constant-product pools only (Raydium, Raydium CP, PumpSwap, Meteora) so the signed accounts stay valid for as long as the plan is armed.
- **Native Android**: Expo SDK 58 / React Native, `expo-background-task` + `expo-task-manager` for the background guard, `expo-notifications` for alarms, `expo-camera` for address QR codes.

## Run it

Install the APK from the release on an Android phone or emulator with an MWA wallet (on an emulator: `npx solana-mobile@latest device install fakewallet`). Open Exit Plan, tap Connect wallet, then:

- **Bag tab:** your wallet. With an empty test wallet, tap "Open the demo bag" (or the address chip, then "Demo bag") to see the paper-vs-real table for $1,000 positions in today's trending Solana tokens.
- **Token screen:** tap any row. Watch it, or "Arm a pre-signed exit".
- **Devnet rehearsal:** Settings, Devnet, "Get devnet SOL" (the devnet RPC faucet is closed, so this copies your address and opens faucet.solana.com; 0.1 SOL is plenty). Open any token and tap "Arm a pre-signed exit" (your own wallet) or "Rehearse an armed exit (devnet)" (the demo bag or any read-only wallet): two Fake Wallet prompts. Then "Fire now" or "Cancel" in the Plans tab and open the transaction in the explorer.

### Build from source

```bash
cd app
npm install
cp .env.example .env          # optional: EXPO_PUBLIC_PROXY_URL defaults to the hosted proxy
npx expo prebuild -p android
cd android && ./gradlew assembleRelease
```

On Windows, build from a short path (see `build-apk.sh`): CMake object paths in `react-native-screens` exceed MAX_PATH from deep folders.

### Proxy

```bash
cd proxy
vercel deploy --prod
vercel env add COINGECKO_API_KEY production   # Analyst or Demo key, never in the app
vercel env add COINGECKO_KEY_KIND production  # "pro" (default) or "demo"
```

`GET /api/cg?p=<coingecko path>&...` forwards only an allowlist of paths, adds the key, and sets CDN cache headers (30 s for trades and liquidity, 10 min for holders and info).

## Layout

```
app/                     Expo app (from the official expo-web3js-wallet template)
  app/(tabs)/bag/        bag, token report, arm screen
  app/(tabs)/plans/      armed exits, guard, log
  app/(tabs)/settings/   network, devnet faucet, thresholds
  app/scan.tsx           QR address scanner
  lib/cg.ts              Coingecko client (through the proxy)
  lib/exit.ts            paper vs real pricing, exit door verdict
  lib/plans.ts           nonce accounts, arm, fire, cancel
  lib/guard.ts           background task, triggers, alarms
  lib/jup.ts             Jupiter quote and swap instructions
proxy/                   Vercel function holding the Coingecko key
```

## Limits

- The background guard runs about every 15 minutes (Android's WorkManager minimum); while the app is open it checks every 30 s.
- Armed mainnet exits route only through constant-product pools; tokens without one can be watched and sold now, but not armed.
- An armed exit sells for the floor or better, never less; if the pool drains below the floor the exit does not send.
- The hackathon APK is signed with the React Native debug key, for sideloading. A dApp Store release needs its own key.

## License

Apache-2.0, as the official template (`app/LICENSE`).
