# Vaultix

Escrow for Indonesian freelancers who are paid in USDC, with an option to lock the rupiah rate.

The client's payment is locked in a smart contract until the work is settled. If the freelancer wants protection from a falling rate, a third user, the option seller, locks rupiah for them in return for a premium.

> **Status: the contracts are on the Base Sepolia testnet, the website can be hosted for free, see [HOSTING.md](HOSTING.md).** The contracts have not been audited and only use mock tokens. Do not use this with real money.

## How it works

1. The freelancer sends an order with the work, price and time to finish.
2. The client checks it and deposits the full price in USDC.
3. Optional: the freelancer requests an option, for example 950 USDC at Rp16,000. A seller accepts by locking the full Rp15,200,000, and receives the premium at once.
4. The freelancer delivers. The client accepts, or stays silent for 48 hours, and the freelancer is paid minus a 5% fee.
5. If the market rate is now lower, the freelancer swaps at the locked rate. If it is higher, they sell at the market and the seller takes the rupiah back.

| What happens | Result |
|---|---|
| Nothing is delivered by the deadline, or the freelancer gives up | The client gets a full refund. The option ends and the seller keeps the premium |
| The client rejects delivered work | Both sides can agree on a split. If they cannot, the arbiter decides |
| The arbiter does not answer for 7 days | The payment can be split in half |
| The freelancer needs more time | The client can move the deadline, up to 3 days before the option ends |

The contracts never read a market rate. The freelancer decides whether to swap, so no price oracle is needed.

## Run it

You need Node.js 24 or 26 and [Foundry](https://getfoundry.sh). On Windows, Foundry also needs the Microsoft Visual C++ Redistributable x64. Next.js 16 does not work with the Node.js 27 alpha.

```sh
cd application
npm run setup   # once: installs libraries and compiles the contracts
npm run dev     # local blockchain, backend and website
```

Stop `npm run dev` before running `npm run setup` again, because Windows locks files that are in use.

- <http://localhost:3000> is the landing page, with an animated walkthrough of five deals.
- <http://localhost:3000/demo> is the role demo. Choose freelancer, client, option seller or arbiter and do only the tasks of that role. It is a simulation in the browser, so it needs no wallet, backend or blockchain.
- <http://localhost:3000/docs> explains orders, disputes, rate options, the contracts, the SDK, the MCP server and the API.
- <http://localhost:3000/app> is the full app that uses the contracts. It starts empty and only shows people who connected their own MetaMask and saved a profile.

MetaMask adds the local network when you connect, and the app gives you free test ETH, USDC and rupiah. To play both sides of an order, use two MetaMask accounts in two browser profiles.

The local blockchain and database are kept in `application/.data`, so profiles and orders are still there after a restart. To start over, stop `npm run dev` and run `npm run reset`. If MetaMask then reports a wrong nonce, clear its activity data for this network in the advanced settings.

To decide disputes yourself, set the arbiter wallet before you start. It cannot take part in orders:

```sh
ARBITER_ADDRESS=0x... npm run dev
```

In PowerShell: `$env:ARBITER_ADDRESS="0x..."; npm run dev`. The arbiter can decide right away on the local chain. The testnet deploy script gives both sides 48 hours to negotiate first.

## Networks

The app follows the chain of the backend, so the same code runs in both places.

| | Local (`npm run dev`) | Base Sepolia testnet |
|---|---|---|
| Accounts | People with their own MetaMask | People with their own MetaMask |
| Test ETH | From the app | From a public faucet |
| Proof | Transaction hashes | Links to BaseScan for every transaction, wallet and contract |

Both show the daily USD rate of the European Central Bank, through [Frankfurter](https://frankfurter.dev). Mainnet is visible in the app but locked, because no contract is deployed there.

| Contract on Base Sepolia | Address |
|---|---|
| VaultixEscrow | [0x5651c380EB2F5B7007E099f7B311f8F51666d052](https://sepolia.basescan.org/address/0x5651c380EB2F5B7007E099f7B311f8F51666d052) |
| VaultixOptions | [0x147753B0F044D77D89e704f5d265FDd529466364](https://sepolia.basescan.org/address/0x147753B0F044D77D89e704f5d265FDd529466364) |
| MockUSDC | [0x6c577ef10aFFf57d1C2EBc13DE8Dd2E9EbFe9eaB](https://sepolia.basescan.org/address/0x6c577ef10aFFf57d1C2EBc13DE8Dd2E9EbFe9eaB) |
| MockIDR | [0x1fC29313A59cD895E734662908b776bBc8Ba548c](https://sepolia.basescan.org/address/0x1fC29313A59cD895E734662908b776bBc8Ba548c) |

The source code of all four is verified on BaseScan, [Sourcify](https://repo.sourcify.dev/84532/0x5651c380EB2F5B7007E099f7B311f8F51666d052) and [Blockscout](https://base-sepolia.blockscout.com/address/0x5651c380EB2F5B7007E099f7B311f8F51666d052).

To run the app on your computer with these contracts, use `npm run dev:testnet` instead of `npm run dev`. Its database is kept in `application/.data-testnet`. The keeper is off until you put `KEEPER_PRIVATE_KEY=0x...` in `application/backend/.env.testnet`, which Git ignores. Use a wallet that only holds a little test ETH.

To host it, follow [HOSTING.md](HOSTING.md), in Indonesian. It uses one Vercel project for the website and the backend, and Neon for PostgreSQL. There the backend has no process that keeps running: it reads new blocks when someone opens the site, and once a day. Locally the backend runs PostgreSQL inside Node.js with [PGlite](https://pglite.dev), so there is nothing to install. The tables are created automatically. Once the backend is on the testnet, the homepage lists the contract addresses with links to BaseScan. If you use your own RPC, set `NEXT_PUBLIC_RPC_URL` for the website before it is built.

## Build on it

**SDK.** `application/sdk` is a TypeScript package that reads orders, calculates payouts and sends transactions with your own wallet. The website build packs it, so it installs from the site:

```sh
npm install viem https://<your site>/vaultix-sdk-0.1.0.tgz
```

```ts
import { Vaultix } from "vaultix-sdk";

const vaultix = new Vaultix(); // Base Sepolia
const order = await vaultix.getOrder(1);
if (order) console.log(order.status, await vaultix.getNextSteps(order));
```

**MCP server.** AI assistants can use Vaultix at `/mcp`. It reads public data, calculates payouts and prepares unsigned transactions. It has no keys, so only your wallet can sign.

```sh
claude mcp add --transport http vaultix https://<your site>/mcp
```

## Test

```sh
cd application
npm test
```

- **Contracts:** unit, time limit, fuzz, invariant and reentrancy tests
- **Backend:** API tests, plus full order and option flows run against Anvil
- **SDK:** payout, rate and time limit rules, plus full flows against Anvil and the API

## Structure

| Folder | Contents |
|---|---|
| `application/contracts` | `VaultixEscrow`, `VaultixOptions`, the mock tokens, tests and the deploy script |
| `application/backend` | Fastify API, event indexer and the keeper that enforces time limits |
| `application/web` | Next.js landing page (`/`), role demo (`/demo`) and the docs (`/docs`), the MCP server (`/mcp`) and the app (`/app`) |
| `application/sdk` | `vaultix-sdk`, the TypeScript package that the MCP server uses too |

After changing a contract, run `npm run build:contracts` to update the ABI in the backend, website and SDK.

## Limitations

- **The arbiter is centralized.** They can only divide the payment between the two sides, but you still have to trust their decision.
- **An option can end during a long dispute.** The app warns about this when the chosen term is short.
- **Mock rupiah.** `MockIDR` stands in for a rupiah stablecoin and has no value.

The product requirements are in [PRD.md](PRD.md), in Indonesian.
