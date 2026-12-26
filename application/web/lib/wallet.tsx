"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  createWalletClient,
  custom,
  defineChain,
  getAddress,
  http,
  type Abi,
  InsufficientFundsError,
  UserRejectedRequestError,
  type Account,
  type Address,
  type Chain,
  type EIP1193Provider,
  type Hex,
} from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { createSiweMessage } from "viem/siwe";
import { escrowAbi, idrAbi, optionsAbi, usdcAbi } from "./abi";
import { api, type AppConfig, type Me } from "./api";

declare global {
  interface Window {
    ethereum?: EIP1193Provider;
  }
}

/** Anvil's public wallets. Only offered while the backend runs on the local chain 31337. */
const LOCAL_CHAIN = 31337;
const ANVIL_MNEMONIC = "test test test test test test test test test test test junk";
export const DEMO_WALLETS = [
  { index: 3, label: "Demo Client" },
  { index: 4, label: "Demo Freelancer A" },
  { index: 5, label: "Demo Freelancer B" },
  { index: 6, label: "Demo Freelancer C" },
  { index: 8, label: "Demo Option Seller" },
  { index: 1, label: "Arbiter" },
  { index: 7, label: "New user" },
];
/** Token errors surface through our contracts, so they have to be decoded there as well. */
const TOKEN_ERRORS = usdcAbi.filter((item) => item.type === "error");
const STORAGE = "vaultix-demo-wallet";

const ERRORS: Record<string, string> = {
  InvalidStatus: "The order has changed. Reload the page.",
  Unauthorized: "This wallet is not allowed to do that.",
  TooEarly: "It is too early for that.",
  TooLate: "The time limit has passed.",
  InvalidDeadline: "That deadline is not valid. It can be up to 90 days from now.",
  InvalidAmount: "That amount is not valid.",
  SettlementMismatch: "The proposal has changed. Check the amounts again.",
  DeadlineBeyondOption: "The option ends too early for that deadline. Extend the option first.",
  InvalidOrderStatus: "The order is not in the right stage for that.",
  InvalidExpiry: "The option must end at least 3 days after the deadline, and within 120 days.",
  OfferMismatch: "The option request has changed. Check the numbers again.",
  NothingToRelease: "There is nothing to take back yet.",
  ERC20InsufficientAllowance: "The token approval was already used. Try again.",
  AlreadyRated: "This order already has a rating.",
  EnforcedPause: "New orders and options are paused by the admin.",
  ERC20InsufficientBalance: "Not enough tokens. Get test tokens on the Account page.",
};

const NO_GAS = "This wallet has no ETH to pay for gas. Get free test ETH first, from the steps on the Freelancers page.";
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const codeOf = (error: unknown) => (error as { code?: number } | null)?.code;
/** Wallets answer 4001 when the person says no, and -32002 while another request is still open. */
const rejected = (error: unknown) =>
  codeOf(error) === 4001 || (error instanceof BaseError && !!error.walk((e) => e instanceof UserRejectedRequestError || codeOf(e) === 4001));
const alreadyOpen = (error: unknown) =>
  codeOf(error) === -32002 || (error instanceof BaseError && !!error.walk((e) => codeOf(e) === -32002));

export function errorText(error: unknown) {
  if (rejected(error)) return "You declined the request in your wallet. Nothing was sent.";
  if (alreadyOpen(error)) return "Your wallet already has a request open. Open the wallet to answer it.";
  if (error instanceof BaseError && error.walk((e) => e instanceof InsufficientFundsError)) return NO_GAS;
  if (error instanceof BaseError) {
    const revert = error.walk((e) => e instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError) {
      const name = revert.data?.errorName ?? "";
      return ERRORS[name] ?? `The contract refused the transaction (${name || "no reason given"}).`;
    }
    return error.shortMessage;
  }
  return error instanceof Error ? error.message : "Something went wrong";
}

interface Signer {
  account: Account | Address;
  provider?: EIP1193Provider;
}

const chainOf = async (provider: EIP1193Provider) => Number(await provider.request({ method: "eth_chainId" }));

function useWalletState() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [signer, setSigner] = useState<Signer | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  /** What the person has to wait for right now, shown next to the button they used. */
  const [phase, setPhase] = useState("");
  const [walletChain, setWalletChain] = useState<number | null>(null);
  const [hasWallet, setHasWallet] = useState(false);

  const refreshMe = useCallback(async () => setMe(await api<Me>("/me").catch(() => null)), []);

  // Restore the session after a reload, but only if the wallet is still the same.
  useEffect(() => {
    (async () => {
      setHasWallet(!!window.ethereum);
      try {
        const loaded = await api<AppConfig>("/config");
        setConfig(loaded);
        const user = await api<Me>("/me").catch(() => null);
        if (!user) return;
        const demo = sessionStorage.getItem(STORAGE);
        if (demo && loaded.chainId === LOCAL_CHAIN) {
          const account = mnemonicToAccount(ANVIL_MNEMONIC, { addressIndex: Number(demo) });
          if (account.address === user.wallet) {
            setSigner({ account });
            setMe(user);
          }
        } else if (window.ethereum) {
          const [address] = await window.ethereum.request({ method: "eth_accounts" });
          if (address && getAddress(address) === user.wallet) {
            setWalletChain(await chainOf(window.ethereum));
            setSigner({ account: user.wallet, provider: window.ethereum });
            setMe(user);
          }
        }
      } catch (e) {
        setError(errorText(e));
      } finally {
        setReady(true);
      }
    })();
  }, []);

  const chain = useMemo(() => {
    if (!config) return null;
    const own = process.env.NEXT_PUBLIC_RPC_URL;
    if (config.chainId === baseSepolia.id) return own ? { ...baseSepolia, rpcUrls: { default: { http: [own] } } } : baseSepolia;
    return defineChain({
      id: config.chainId,
      name: config.chainId === LOCAL_CHAIN ? "Anvil Local" : `Chain ${config.chainId}`,
      nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
      rpcUrls: { default: { http: [own ?? "http://127.0.0.1:8545"] } },
    });
  }, [config]);
  const reader = useMemo(
    () => chain && createPublicClient({ chain: chain as Chain, transport: http(), pollingInterval: chain.id === LOCAL_CHAIN ? 500 : 2_000 }),
    [chain],
  );

  const logout = useCallback(async () => {
    await api("/auth/logout", { method: "POST" }).catch(() => null);
    sessionStorage.removeItem(STORAGE);
    setMe(null);
    setSigner(null);
  }, []);

  // Switching accounts in the wallet ends the old session.
  useEffect(() => {
    const provider = signer?.provider;
    if (!provider) return;
    const changed = () => void logout();
    const moved = (id: string) => setWalletChain(Number(id));
    provider.on("accountsChanged", changed);
    provider.on("chainChanged", moved);
    return () => {
      provider.removeListener("accountsChanged", changed);
      provider.removeListener("chainChanged", moved);
    };
  }, [signer, logout]);

  /** Moves the wallet to the network of the contracts, and adds that network if the wallet does not know it. */
  async function useNetwork(provider: EIP1193Provider) {
    if (!chain) throw new Error("The backend is not ready yet");
    if ((await chainOf(provider)) !== chain.id) {
      setPhase(`Switch to ${chain.name} in your wallet…`);
      const wallet = createWalletClient({ chain: chain as Chain, transport: custom(provider) });
      try {
        await wallet.switchChain({ id: chain.id });
      } catch (e) {
        if (rejected(e) || alreadyOpen(e)) throw e;
        await wallet.addChain({ chain: chain as Chain });
      }
    }
    const now = await chainOf(provider);
    setWalletChain(now);
    if (now !== chain.id) throw new Error(`Your wallet is still on another network. Switch it to ${chain.name}.`);
  }

  /** Clears the waiting text, whether the task worked or not. */
  async function phased<T>(task: () => Promise<T>) {
    try {
      return await task();
    } finally {
      setPhase("");
    }
  }

  const login = (demoIndex?: number) => phased(() => signIn(demoIndex));
  const switchNetwork = () => phased(() => useNetwork(signer!.provider!));

  async function signIn(demoIndex?: number) {
    if (!config || !chain) throw new Error("The backend is not ready yet");
    let next: Signer;
    if (demoIndex !== undefined && config.chainId === LOCAL_CHAIN) {
      next = { account: mnemonicToAccount(ANVIL_MNEMONIC, { addressIndex: demoIndex }) };
    } else {
      if (!window.ethereum) throw new Error("MetaMask was not found in this browser. Install it, then reload this page.");
      setPhase("Choose an account in your wallet…");
      const [address] = await window.ethereum.request({ method: "eth_requestAccounts" });
      if (!address) throw new Error("No wallet account was selected");
      next = { account: getAddress(address), provider: window.ethereum };
      await useNetwork(window.ethereum);
    }
    const address = typeof next.account === "string" ? next.account : next.account.address;
    const { nonce } = await api<{ nonce: string }>("/auth/nonce", { method: "POST" });
    const message = createSiweMessage({
      address,
      chainId: config.chainId,
      domain: window.location.host,
      uri: window.location.origin,
      version: "1",
      nonce,
      statement: "Sign in to Vaultix. This signature does not move any funds.",
    });
    const wallet = createWalletClient({ account: next.account, transport: next.provider ? custom(next.provider) : http(chain.rpcUrls.default.http[0]) });
    if (next.provider) setPhase("Sign the message in your wallet. It is free…");
    const signature = await wallet.signMessage({ account: next.account, message });
    await api("/auth/verify", { json: { message, signature } });
    if (demoIndex !== undefined) sessionStorage.setItem(STORAGE, String(demoIndex));
    else sessionStorage.removeItem(STORAGE);
    setSigner(next);
    await refreshMe();
  }

  const write = (...call: Parameters<typeof transact>) => phased(() => transact(...call));

  async function transact(address: Address, abi: Abi, functionName: string, args: unknown[]): Promise<Hex> {
    if (!signer || !chain || !reader) throw new Error("Connect a wallet first");
    if (signer.provider) {
      await useNetwork(signer.provider);
      if ((await reader.getBalance({ address: signer.account as Address })) === 0n) throw new Error(NO_GAS);
    }
    // Simulate first, so errors show up before the user pays for gas.
    const { request } = await reader.simulateContract({
      account: signer.account,
      address,
      abi: [...abi, ...TOKEN_ERRORS],
      functionName,
      args,
    });
    const wallet = createWalletClient({
      account: signer.account,
      chain: chain as Chain,
      transport: signer.provider ? custom(signer.provider) : http(),
    });
    if (signer.provider) setPhase(functionName === "approve" ? "Allow the exact amount in your wallet…" : "Confirm the transaction in your wallet…");
    const hash = await wallet.writeContract(request);
    setPhase("Waiting for the blockchain…");
    const receipt = await reader.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error("The transaction failed on the blockchain");
    if (address === config!.escrow || address === config!.options) await copied(Number(receipt.blockNumber));
    return hash;
  }

  /** The backend copies new blocks with a small delay. Without waiting, the page would still show the old order. */
  async function copied(block: number) {
    setPhase("Updating the page…");
    for (const until = Date.now() + 45_000; Date.now() < until; await sleep(700)) {
      const status = await api<{ block: number }>("/status").catch(() => null);
      if (status && status.block >= block) return;
    }
  }

  const send = (functionName: string, ...args: unknown[]) => write(config!.escrow, escrowAbi as Abi, functionName, args);
  const sendOption = (functionName: string, ...args: unknown[]) =>
    write(config!.options, optionsAbi as Abi, functionName, args);
  const faucet = (token: "token" | "rupiah") => write(config![token], (token === "token" ? usdcAbi : idrAbi) as Abi, "faucet", []);

  async function balance() {
    const read = (address: Address) => reader!.readContract({ address, abi: usdcAbi, functionName: "balanceOf", args: [me!.wallet] });
    const [eth, usdc, rupiah] = await Promise.all([reader!.getBalance({ address: me!.wallet }), read(config!.token), read(config!.rupiah)]);
    return { eth, usdc, rupiah };
  }

  /** Approves only the amount needed, never an unlimited one. */
  async function approve(token: "token" | "rupiah", spender: "escrow" | "options", amount: bigint) {
    const allowance = await reader!.readContract({
      address: config![token],
      abi: usdcAbi,
      functionName: "allowance",
      args: [me!.wallet, config![spender]],
    });
    if (allowance < amount) await write(config![token], usdcAbi as Abi, "approve", [config![spender], amount]);
  }

  const chainOrder = (id: number) =>
    reader!.readContract({ address: config!.escrow, abi: escrowAbi, functionName: "getOrder", args: [BigInt(id)] });

  return {
    // Without the config the mode is unknown, so nothing may offer a demo role or a wallet yet.
    config, me, ready: ready && config !== null, error, isLocal: config?.chainId === LOCAL_CHAIN,
    phase, hasWallet, network: chain?.name ?? "",
    /** Block explorer for the public network. A local chain has none. */
    explorer: (chain as Chain | null)?.blockExplorers?.default.url ?? null,
    usesProvider: !!signer?.provider,
    wrongNetwork: !!signer?.provider && !!chain && walletChain !== null && walletChain !== chain.id,
    switchNetwork,
    login, logout, refreshMe, send, sendOption, faucet, balance, approve, chainOrder,
  };
}

const WalletContext = createContext<ReturnType<typeof useWalletState> | null>(null);

export function WalletProvider({ children }: { children: ReactNode }) {
  return <WalletContext value={useWalletState()}>{children}</WalletContext>;
}

export function useWallet() {
  const value = useContext(WalletContext);
  if (!value) throw new Error("WalletProvider is missing");
  return value;
}
