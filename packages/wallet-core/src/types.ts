export type ChainFamily =
  | "evm"
  | "bitcoin"
  | "tron"
  | "xrpl"
  | "solana"
  | "stellar";

export interface ChainRef {
  readonly family: ChainFamily;
  readonly network: string;
}

export interface ChainNetwork {
  readonly id: string;
  readonly family: ChainFamily;
  readonly name: string;
  readonly chainId?: number;
  readonly environment: "mainnet";
}

export interface WalletAccount {
  readonly id: string;
  readonly address: string;
  readonly networkId: string;
  readonly label?: string;
}

export interface KeyVault {
  /** Platform implementations keep secret material inside an OS-backed secure boundary. */
  createAccount(): Promise<{ address: string }>;
  sign(payload: Uint8Array, accountId: string): Promise<Uint8Array>;
  lock(): Promise<void>;
}

export type RiskLevel = "unknown" | "low" | "medium" | "high" | "critical";

export interface RiskFinding {
  readonly code: string;
  readonly level: Exclude<RiskLevel, "unknown">;
  readonly title: string;
  readonly evidence: readonly string[];
  readonly observedAt: string;
}

export interface RiskAssessment {
  readonly level: RiskLevel;
  readonly findings: readonly RiskFinding[];
  readonly isComplete: boolean;
}
