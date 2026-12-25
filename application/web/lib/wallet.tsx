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
  type Account,
  type Address,
  type EIP1193Provider,
  type Hex,
} from "viem";
import { mnemonicToAccount } from "viem/accounts";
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
const RPC = process.env.NEXT_PUBLIC_RPC_URL ?? "http://127.0.0.1:8545";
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

export function errorText(error: unknown) {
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

function useWalletState() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [signer, setSigner] = useState<Signer | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");

  const refreshMe = useCallback(async () => setMe(await api<Me>("/me").catch(() => null)), []);

  // Restore the session after a reload, but only if the wallet is still the same.
  useEffect(() => {
    (async () => {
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

  const chain = useMemo(
    () =>
      config &&
      defineChain({
        id: config.chainId,
        name: config.chainId === LOCAL_CHAIN ? "Anvil Local" : config.chainId === 84532 ? "Base Sepolia" : `Chain ${config.chainId}`,
        nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
        rpcUrls: { default: { http: [RPC] } },
      }),
    [config],
  );
  const reader = useMemo(() => chain && createPublicClient({ chain, transport: http(RPC), pollingInterval: 1_000 }), [chain]);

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
    provider.on("accountsChanged", changed);
    return () => provider.removeListener("accountsChanged", changed);
  }, [signer, logout]);

  async function login(demoIndex?: number) {
    if (!config || !chain) throw new Error("The backend is not ready yet");
    let next: Signer;
    if (demoIndex !== undefined && config.chainId === LOCAL_CHAIN) {
      next = { account: mnemonicToAccount(ANVIL_MNEMONIC, { addressIndex: demoIndex }) };
    } else {
      if (!window.ethereum) throw new Error("No browser wallet such as MetaMask was found");
      const [address] = await window.ethereum.request({ method: "eth_requestAccounts" });
      if (!address) throw new Error("No wallet account was selected");
      next = { account: getAddress(address), provider: window.ethereum };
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
    const wallet = createWalletClient({ account: next.account, transport: next.provider ? custom(next.provider) : http(RPC) });
    const signature = await wallet.signMessage({ account: next.account, message });
    await api("/auth/verify", { json: { message, signature } });
    if (demoIndex !== undefined) sessionStorage.setItem(STORAGE, String(demoIndex));
    else sessionStorage.removeItem(STORAGE);
    setSigner(next);
    await refreshMe();
  }

  async function write(address: Address, abi: Abi, functionName: string, args: unknown[]): Promise<Hex> {
    if (!signer || !chain || !reader) throw new Error("Connect a wallet first");
    if (signer.provider) {
      const wallet = createWalletClient({ chain, transport: custom(signer.provider) });
      if ((await wallet.getChainId()) !== chain.id)
        await wallet.switchChain({ id: chain.id }).catch(() => wallet.addChain({ chain }));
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
      chain,
      transport: signer.provider ? custom(signer.provider) : http(RPC),
    });
    const hash = await wallet.writeContract(request);
    const receipt = await reader.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error("The transaction failed on the blockchain");
    return hash;
  }

  const send = (functionName: string, ...args: unknown[]) => write(config!.escrow, escrowAbi as Abi, functionName, args);
  const sendOption = (functionName: string, ...args: unknown[]) =>
    write(config!.options, optionsAbi as Abi, functionName, args);
  const faucet = (token: "token" | "rupiah") => write(config![token], (token === "token" ? usdcAbi : idrAbi) as Abi, "faucet", []);

  async function balance() {
    const read = (address: Address) => reader!.readContract({ address, abi: usdcAbi, functionName: "balanceOf", args: [me!.wallet] });
    const [usdc, rupiah] = await Promise.all([read(config!.token), read(config!.rupiah)]);
    return { usdc, rupiah };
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
