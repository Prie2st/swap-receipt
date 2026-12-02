// Connect any Solana wallet that supports the Wallet Standard (Phantom, Solflare,
// Backpack, ...). We only read the public address: nothing is signed or sent.

"use client";

import { getWallets } from "@wallet-standard/app";
import type { Wallet, WalletAccount } from "@wallet-standard/base";

type ConnectFeature = { "standard:connect": { connect: () => Promise<{ accounts: readonly WalletAccount[] }> } };

export function solanaWallets(): Wallet[] {
  return getWallets()
    .get()
    .filter((w) => w.chains.some((c) => c.startsWith("solana:")) && "standard:connect" in w.features);
}

export function onWalletsChange(cb: () => void): () => void {
  const { on } = getWallets();
  const off1 = on("register", cb);
  const off2 = on("unregister", cb);
  return () => {
    off1();
    off2();
  };
}

export async function connectWallet(wallet: Wallet): Promise<string> {
  const feature = (wallet.features as unknown as ConnectFeature)["standard:connect"];
  const { accounts } = await feature.connect();
  const account = accounts.find((a) => a.chains.some((c) => c.startsWith("solana:"))) ?? accounts[0];
  if (!account) throw new Error("The wallet did not share an account.");
  return account.address;
}
