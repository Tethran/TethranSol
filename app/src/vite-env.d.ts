/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SOLANA_RPC?: string;
  readonly VITE_SOLANA_CLUSTER?: string;
  readonly VITE_PROGRAM_ID?: string;
  readonly VITE_USDC_MINT?: string;
  readonly VITE_TETHRAN_API_URL?: string;
  readonly VITE_PUBLIC_URL?: string;
  readonly VITE_OFFRAMP_SETTLEMENT?: string;
  readonly VITE_USDC_NGN_RATE?: string;
  readonly VITE_POLLAR_API_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
