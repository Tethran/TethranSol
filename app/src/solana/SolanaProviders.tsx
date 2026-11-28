import { useMemo, useEffect, useState, type ReactNode } from "react";
import { ConnectionProvider, WalletProvider, useWallet } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { PhantomWalletAdapter } from "@solana/wallet-adapter-phantom";
import { SolflareWalletAdapter } from "@solana/wallet-adapter-solflare";
import { appEscrowConfig } from "./env";
import { useQueryClient } from "@tanstack/react-query";
import { setWallet } from "./session";
import { syncOnchain } from "./share";

import "@solana/wallet-adapter-react-ui/styles.css";

function WalletBridge() {
  const wallet = useWallet();
  const qc = useQueryClient();
  // Discover escrows where this wallet is client, freelancer or arbiter, so a second person on a fresh browser sees them.
  useEffect(() => {
    if (!wallet.publicKey) return;
    let cancelled = false;
    syncOnchain(wallet.publicKey.toBase58())
      .then((n) => { if (!cancelled && n > 0) void qc.invalidateQueries(); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [wallet.publicKey, qc]);
  useEffect(() => {
    if (wallet.connected && wallet.publicKey && wallet.signTransaction && wallet.signAllTransactions) {
      setWallet({
        publicKey: wallet.publicKey,
        signTransaction: wallet.signTransaction,
        signAllTransactions: wallet.signAllTransactions,
      });
    } else {
      setWallet(null);
    }
  }, [wallet.connected, wallet.publicKey, wallet.signTransaction, wallet.signAllTransactions]);
  return null;
}

export function SolanaProviders({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const cfg = appEscrowConfig();
  const wallets = useMemo(() => (ready ? [new PhantomWalletAdapter(), new SolflareWalletAdapter()] : []), [ready]);
  return (
    <ConnectionProvider endpoint={cfg.rpcUrl}>
      <WalletProvider wallets={wallets} autoConnect={ready}>
        <WalletModalProvider>
          <WalletBridge />
          {children}
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
