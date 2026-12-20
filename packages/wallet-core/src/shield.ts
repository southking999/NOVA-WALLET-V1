export type ShieldRiskLevel = "unknown" | "low" | "medium" | "high" | "critical";

export interface TokenIdentityCheck {
  readonly status: "format-valid" | "invalid";
  readonly riskLevel: ShieldRiskLevel;
  readonly isComplete: false;
  readonly identityKey: string | null;
  readonly evidence: readonly string[];
}

export interface ApprovalCallCheck {
  readonly kind: "erc20-approve" | "nft-set-approval-for-all" | "unknown" | "invalid";
  readonly riskLevel: ShieldRiskLevel;
  readonly isComplete: false;
  readonly targetAddress: string | null;
  readonly spenderAddress: string | null;
  readonly allowance: string | null;
  readonly summary: string;
  readonly evidence: readonly string[];
}

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const HEX_DATA = /^0x(?:[0-9a-fA-F]{2})+$/;
const MAX_UINT256 = (1n << 256n) - 1n;
const APPROVE_SELECTOR = "0x095ea7b3";
const SET_APPROVAL_FOR_ALL_SELECTOR = "0xa22cb465";

function validAddress(value: string): boolean {
  return ADDRESS.test(value.trim());
}

/**
 * Identifies an EVM token candidate by chain ID + contract address only.
 * This deliberately does not claim that code, metadata, liquidity, or project
 * ownership has been verified on-chain.
 */
export function inspectTokenIdentity(input: {
  chainId: number;
  contractAddress: string;
}): TokenIdentityCheck {
  const address = input.contractAddress.trim();
  const validChain = Number.isSafeInteger(input.chainId) && input.chainId > 0;
  const validContract = validAddress(address);

  if (!validChain || !validContract) {
    return {
      status: "invalid",
      riskLevel: "unknown",
      isComplete: false,
      identityKey: null,
      evidence: [
        !validChain ? "链 ID 必须是正整数。" : "",
        !validContract ? "合约地址格式不正确，必须是 0x 开头的 40 位十六进制地址。" : ""
      ].filter(Boolean)
    };
  }

  return {
    status: "format-valid",
    riskLevel: "low",
    isComplete: false,
    identityKey: `eip155:${input.chainId}/erc20:${address.toLowerCase()}`,
    evidence: [
      "资产身份键由 EVM chain ID + 合约地址组成，不使用 Token 名称、图标或价格作为身份。",
      "当前仅完成格式与身份键检查；尚未读取链上代码、名称、符号、发行方或风险情报。"
    ]
  };
}

/**
 * Reviews common approval calldata locally before signing.
 * This is a calldata parser, not a live chain scan or a transaction-signing
 * firewall. Unknown or malformed calls remain explicitly unverified (R1 baseline), never safe.
 */
export function inspectEvmApprovalCall(input: {
  targetAddress: string;
  calldata: string;
}): ApprovalCallCheck {
  const target = input.targetAddress.trim();
  const data = input.calldata.trim();
  const invalid = (summary: string, evidence: readonly string[] = []): ApprovalCallCheck => ({
    kind: "invalid",
    riskLevel: validAddress(target) ? "low" : "unknown",
    isComplete: false,
    targetAddress: validAddress(target) ? target : null,
    spenderAddress: null,
    allowance: null,
    summary,
    evidence
  });

  if (!validAddress(target)) {
    return invalid("合约目标地址格式无效。", ["无法确认这段调用数据将发送给哪个合约。"]);
  }
  if (!HEX_DATA.test(data)) {
    return invalid("调用数据不是有效的十六进制字节串。", ["请粘贴完整的 0x 开头 calldata。"]);
  }

  const selector = data.slice(0, 10).toLowerCase();

  if (selector === APPROVE_SELECTOR) {
    if (data.length !== 138) {
      return invalid("ERC-20 approve 调用数据长度不正确。", ["标准 approve(address,uint256) 应包含两个 32 字节参数。"]);
    }
    const spenderWord = data.slice(10, 74);
    const spender = `0x${spenderWord.slice(24)}`;
    if (!/^0{24}/i.test(spenderWord) || !validAddress(spender)) {
      return invalid("approve 的授权对象地址编码无效。");
    }

    const amountWord = data.slice(74, 138);
    const amount = BigInt(`0x${amountWord}`);
    if (amount === 0n) {
      return {
        kind: "erc20-approve",
        riskLevel: "low",
        isComplete: false,
        targetAddress: target,
        spenderAddress: spender,
        allowance: "0",
        summary: "这段调用把授权额度设为 0（撤销该项额度）。",
        evidence: ["仅根据粘贴的 calldata 解码；未核实链上当前授权状态或交易上下文。"]
      };
    }
    if (amount >= MAX_UINT256 / 2n) {
      return {
        kind: "erc20-approve",
        riskLevel: "high",
        isComplete: false,
        targetAddress: target,
        spenderAddress: spender,
        allowance: amount.toString(),
        summary: "检测到接近 uint256 上限的授权额度，通常意味着无限额度授权。",
        evidence: [
          `授权对象：${spender}`,
          "若交易成功，对方可能持续转走该 Token 合约允许的资产，直到授权被撤销或额度耗尽。",
          "尚未读取链上现有授权、spender 合约身份或交易模拟结果。"
        ]
      };
    }
    return {
      kind: "erc20-approve",
      riskLevel: "medium",
      isComplete: false,
      targetAddress: target,
      spenderAddress: spender,
      allowance: amount.toString(),
      summary: "检测到非零 ERC-20 授权额度。请确认授权对象与额度确实符合预期。",
      evidence: [
        `授权对象：${spender}`,
        `原始额度（最小单位）：${amount.toString()}`,
        "未读取 Token 精度、链上当前授权或 spender 合约身份。"
      ]
    };
  }

  if (selector === SET_APPROVAL_FOR_ALL_SELECTOR) {
    if (data.length !== 138) {
      return invalid("NFT setApprovalForAll 调用数据长度不正确。");
    }
    const operatorWord = data.slice(10, 74);
    const operator = `0x${operatorWord.slice(24)}`;
    if (!/^0{24}/i.test(operatorWord) || !validAddress(operator)) {
      return invalid("NFT operator 地址编码无效。");
    }
    const approvedWord = data.slice(74, 138);
    if (!/^0{63}[01]$/i.test(approvedWord)) {
      return invalid("NFT operator 授权标志无效。");
    }
    const approved = approvedWord.endsWith("1");
    return {
      kind: "nft-set-approval-for-all",
      riskLevel: approved ? "high" : "low",
      isComplete: false,
      targetAddress: target,
      spenderAddress: operator,
      allowance: approved ? "all" : "none",
      summary: approved
        ? "检测到 NFT setApprovalForAll：正在允许 operator 管理该合约下的全部 NFT。"
        : "这段调用正在关闭该 operator 的 NFT 全量管理权限。",
      evidence: [
        `Operator：${operator}`,
        approved
          ? "全量 NFT 授权可能让 operator 转移该合约下的所有相关 NFT。"
          : "仅根据粘贴的 calldata 解码；未核实链上当前授权状态。"
      ]
    };
  }

  return {
    kind: "unknown",
    riskLevel: "low",
    isComplete: false,
    targetAddress: target,
    spenderAddress: null,
    allowance: null,
    summary: "未识别此交易方法，NOVA Shield 不会把未知调用判定为安全。",
    evidence: [
      `方法选择器：${selector}`,
      "当前仅识别 ERC-20 approve 和 NFT setApprovalForAll 两类常见授权调用。",
      "请勿在无法理解交易内容时签名。"
    ]
  };
}


/**
 * Reviews the transaction intent before the signing UI.
 * Native transfers remain an R1 advisory because the receiver identity and
 * purpose cannot be proven from transaction bytes alone. Contract calls are
 * delegated to the calldata parser; unknown selectors remain R1, not safe.
 */
export interface EvmTransactionInspection {
  readonly kind: "native-transfer" | ApprovalCallCheck["kind"];
  readonly transactionType: "native-transfer" | "contract-call";
  readonly riskLevel: ShieldRiskLevel;
  readonly isComplete: false;
  readonly targetAddress: string | null;
  readonly spenderAddress: string | null;
  readonly allowance: string | null;
  readonly summary: string;
  readonly evidence: readonly string[];
}

export function inspectEvmTransaction(input: {
  recipient: string;
  value: bigint;
  calldata?: string;
}): EvmTransactionInspection {
  const recipient = input.recipient.trim();
  const calldata = (input.calldata ?? "0x").trim();

  if (!validAddress(recipient)) {
    return {
      kind: "invalid",
      transactionType: "contract-call",
      riskLevel: "unknown",
      isComplete: false,
      targetAddress: null,
      spenderAddress: null,
      allowance: null,
      summary: "无法识别收款目标地址；交易内容尚未得到可靠解析。",
      evidence: ["签名前必须核对完整收款地址。"]
    };
  }

  if (input.value < 0n) {
    return {
      kind: "invalid",
      transactionType: "contract-call",
      riskLevel: "low",
      isComplete: false,
      targetAddress: recipient,
      spenderAddress: null,
      allowance: null,
      summary: "交易金额参数无效，当前解析结果不完整。",
      evidence: ["Shield 提醒不代替钱包协议校验。"]
    };
  }

  if (calldata === "0x" && input.value > 0n) {
    return {
      kind: "native-transfer",
      transactionType: "native-transfer",
      riskLevel: "low",
      isComplete: false,
      targetAddress: recipient,
      spenderAddress: null,
      allowance: null,
      summary: "已识别为 ETH / BNB 原生资产转账（无合约调用数据）。收款地址身份与用途仍无法仅凭交易内容核实。",
      evidence: [
        `收款地址：${recipient}`,
        `原生资产数量（wei）：${input.value.toString()}`,
        "未证明收款地址属于预期个人、交易所或服务商；请逐字符核对地址。"
      ]
    };
  }

  return {
    ...inspectEvmApprovalCall({ targetAddress: recipient, calldata }),
    transactionType: "contract-call"
  };
}

export interface TronNativeTransferInspection {
  readonly kind: "native-transfer" | "invalid";
  readonly riskLevel: ShieldRiskLevel;
  readonly isComplete: false;
  readonly fromAddress: string | null;
  readonly toAddress: string | null;
  readonly amountSun: string | null;
  readonly summary: string;
  readonly evidence: readonly string[];
}

/**
 * Pre-sign advisory for a plain native TRX transfer.
 * R1 means the transaction structure is understood but receiver identity and
 * purpose are not established by this inspection. It never vetoes the action.
 */
export function inspectTronNativeTransfer(input: {
  readonly from: string;
  readonly to: string;
  readonly amountSun: bigint;
}): TronNativeTransferInspection {
  const from = input.from.trim();
  const to = input.to.trim();
  if (!validTronAddress(from) || !validTronAddress(to)) {
    return {
      kind: "invalid",
      riskLevel: "unknown",
      isComplete: false,
      fromAddress: validTronAddress(from) ? from : null,
      toAddress: validTronAddress(to) ? to : null,
      amountSun: null,
      summary: "TRON 地址格式未通过检查；请重新核对发送与接收地址。",
      evidence: ["Shield 无法可靠识别交易双方地址。"]
    };
  }
  if (input.amountSun <= 0n) {
    return {
      kind: "invalid",
      riskLevel: "low",
      isComplete: false,
      fromAddress: from,
      toAddress: to,
      amountSun: input.amountSun.toString(),
      summary: "TRX 数量必须大于零。",
      evidence: ["此提示是交易参数校验结果，不是风险判断。"]
    };
  }
  return {
    kind: "native-transfer",
    riskLevel: "low",
    isComplete: false,
    fromAddress: from,
    toAddress: to,
    amountSun: input.amountSun.toString(),
    summary: "已识别为原生 TRX TransferContract。接收地址身份和付款目的尚未核实，需用户逐字符确认。",
    evidence: [
      `发送地址：${from}`,
      `接收地址：${to}`,
      `转账数量（SUN）：${input.amountSun.toString()}`,
      "未知或未标记的钱包地址按普通 R1 未验证提醒处理，不代表安全，也不会被默认禁止收款或付款。"
    ]
  };
}

export interface Trc20ApprovalCheck {
  readonly kind: "trc20-approve" | "trc20-increase-allowance" | "trc20-decrease-allowance" | "unknown" | "invalid";
  readonly riskLevel: ShieldRiskLevel;
  readonly isComplete: false;
  readonly targetAddress: string | null;
  readonly spenderAddress: string | null;
  readonly allowance: string | null;
  readonly summary: string;
  readonly evidence: readonly string[];
}

const TRON_BASE58_ADDRESS = /^T[1-9A-HJ-NP-Za-km-z]{33}$/;
const TRON_HEX_ADDRESS = /^41[0-9a-fA-F]{40}$/;
const INCREASE_ALLOWANCE_SELECTOR = "0x39509351";
const DECREASE_ALLOWANCE_SELECTOR = "0xa457c2d7";

function validTronAddress(value: string): boolean {
  const address = value.trim();
  return TRON_BASE58_ADDRESS.test(address) || TRON_HEX_ADDRESS.test(address);
}

/**
 * Parses TRC-20 approval calls. TRC-20 uses the familiar Solidity ABI selectors,
 * but the contract and spender addresses belong to the TRON address namespace.
 * This only decodes the supplied transaction data; it does not query chain state.
 */
export function inspectTrc20ApprovalCall(input: {
  targetAddress: string;
  calldata: string;
}): Trc20ApprovalCheck {
  const target = input.targetAddress.trim();
  const rawData = input.calldata.trim();
  // TronGrid commonly returns raw transaction data without a 0x prefix.
  const data = rawData.startsWith("0x") ? rawData : "0x" + rawData;
  const invalid = (summary: string, evidence: readonly string[] = []): Trc20ApprovalCheck => ({
    kind: "invalid",
    riskLevel: validTronAddress(target) ? "low" : "unknown",
    isComplete: false,
    targetAddress: validTronAddress(target) ? target : null,
    spenderAddress: null,
    allowance: null,
    summary,
    evidence
  });

  if (!validTronAddress(target)) {
    return invalid("TRON 合约地址格式无效。", [
      "请使用 T 开头的 TRON Base58 地址，或 41 开头的 21 字节十六进制地址。"
    ]);
  }
  if (!HEX_DATA.test(data)) {
    return invalid("TRC-20 调用数据不是有效的十六进制 ABI 数据。");
  }

  const selector = data.slice(0, 10).toLowerCase();
  const methods = new Map<string, Trc20ApprovalCheck["kind"]>([
    [APPROVE_SELECTOR, "trc20-approve"],
    [INCREASE_ALLOWANCE_SELECTOR, "trc20-increase-allowance"],
    [DECREASE_ALLOWANCE_SELECTOR, "trc20-decrease-allowance"]
  ]);
  const kind = methods.get(selector);

  if (!kind) {
    return {
      kind: "unknown",
      riskLevel: "low",
      isComplete: false,
      targetAddress: target,
      spenderAddress: null,
      allowance: null,
      summary: "未识别此 TRC-20 方法，NOVA Shield 不会把未知调用判定为安全。",
      evidence: [
        `方法选择器：${selector}`,
        "当前识别 approve、increaseAllowance 和 decreaseAllowance 三种常见授权方法。"
      ]
    };
  }

  if (data.length !== 138) {
    return invalid("TRC-20 授权调用数据长度不正确。", [
      "标准授权函数应包含 spender 地址和 uint256 数值两个 32 字节参数。"
    ]);
  }

  const spenderWord = data.slice(10, 74);
  const spenderPayload = spenderWord.slice(24);
  if (!/^0{24}/i.test(spenderWord) || !/^[0-9a-fA-F]{40}$/.test(spenderPayload)) {
    return invalid("TRC-20 授权对象地址编码无效。");
  }
  const spender = `41${spenderPayload.toLowerCase()}`;
  const amountWord = data.slice(74, 138);
  const amount = BigInt(`0x${amountWord}`);

  if (kind === "trc20-decrease-allowance") {
    return {
      kind,
      riskLevel: "low",
      isComplete: false,
      targetAddress: target,
      spenderAddress: spender,
      allowance: amount.toString(),
      summary: "检测到 decreaseAllowance：这段调用意图减少既有授权额度。",
      evidence: [
        `授权对象（TRON hex）：${spender}`,
        `减少额度（最小单位）：${amount.toString()}`,
        "未读取链上原有授权，因此无法确认执行后的最终额度。"
      ]
    };
  }

  if (amount === 0n) {
    return {
      kind,
      riskLevel: "low",
      isComplete: false,
      targetAddress: target,
      spenderAddress: spender,
      allowance: "0",
      summary: kind === "trc20-approve"
        ? "检测到 approve(0)：这段调用意图将该授权额度设为 0。"
        : "检测到 increaseAllowance(0)：本次调用不增加授权额度。",
      evidence: ["仅根据粘贴的 calldata 解码；未核实链上当前授权状态。"]
    };
  }

  if (amount >= MAX_UINT256 / 2n) {
    return {
      kind,
      riskLevel: "high",
      isComplete: false,
      targetAddress: target,
      spenderAddress: spender,
      allowance: amount.toString(),
      summary: "检测到接近 uint256 上限的 TRC-20 授权操作，可能形成极大额度授权。",
      evidence: [
        `授权对象（TRON hex）：${spender}`,
        "若授权交易成功，授权对象可能转移此 TRC-20 合约允许支配的代币。",
        "尚未读取链上当前授权、spender 合约身份或交易模拟结果。"
      ]
    };
  }

  return {
    kind,
    riskLevel: "medium",
    isComplete: false,
    targetAddress: target,
    spenderAddress: spender,
    allowance: amount.toString(),
    summary: kind === "trc20-approve"
      ? "检测到非零 TRC-20 授权额度，请核实授权对象与额度。"
      : "检测到 increaseAllowance：这段调用将增加授权额度，请核实授权对象与原有额度。",
    evidence: [
      `授权对象（TRON hex）：${spender}`,
      `额度参数（最小单位）：${amount.toString()}`,
      "未读取 Token 精度及链上原有授权状态。"
    ]
  };
}

export interface SolanaTokenAuthorityCheck {
  readonly kind: "spl-approve" | "spl-approve-checked" | "spl-revoke" | "spl-set-authority" | "unknown" | "invalid";
  readonly riskLevel: ShieldRiskLevel;
  readonly isComplete: false;
  readonly targetAddress: string | null;
  readonly delegateAddress: string | null;
  readonly amount: string | null;
  readonly summary: string;
  readonly evidence: readonly string[];
}

export const SOLANA_TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const SOLANA_TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function decodeBase58(value: string): Uint8Array | null {
  if (!value || [...value].some((character) => !BASE58_ALPHABET.includes(character))) return null;
  let decoded = 0n;
  for (const character of value) {
    decoded = decoded * 58n + BigInt(BASE58_ALPHABET.indexOf(character));
  }
  const bytes: number[] = [];
  while (decoded > 0n) {
    bytes.unshift(Number(decoded & 0xffn));
    decoded >>= 8n;
  }
  let leadingZeroes = 0;
  while (leadingZeroes < value.length && value[leadingZeroes] === "1") leadingZeroes += 1;
  return Uint8Array.from([...new Array<number>(leadingZeroes).fill(0), ...bytes]);
}

function encodeBase58(bytes: Uint8Array): string {
  let value = 0n;
  for (const byte of bytes) value = (value << 8n) | BigInt(byte);
  let encoded = "";
  while (value > 0n) {
    const remainder = Number(value % 58n);
    encoded = BASE58_ALPHABET[remainder] + encoded;
    value /= 58n;
  }
  let leadingZeroes = 0;
  while (leadingZeroes < bytes.length && bytes[leadingZeroes] === 0) leadingZeroes += 1;
  return "1".repeat(leadingZeroes) + encoded;
}

function isSolanaPublicKey(value: string | undefined): value is string {
  if (!value) return false;
  return decodeBase58(value)?.length === 32;
}

function readU64LittleEndian(bytes: Uint8Array, offset: number): bigint {
  let value = 0n;
  for (let index = 7; index >= 0; index -= 1) {
    value = (value << 8n) | BigInt(bytes[offset + index] ?? 0);
  }
  return value;
}

/**
 * Parses one raw Solana SPL Token / Token-2022 instruction.
 * The caller supplies instruction data as the base58 string used by Solana RPC
 * and the ordered account metas from that same instruction.
 *
 * This intentionally supports common delegate and SetAuthority operations only.
 * Unsupported instructions/extensions remain explicitly unverified (R1 baseline), never safe.
 */
export function inspectSolanaTokenInstruction(input: {
  programId: string;
  instructionData: string;
  accounts: readonly string[];
}): SolanaTokenAuthorityCheck {
  const programId = input.programId.trim();
  const data = decodeBase58(input.instructionData.trim());
  const accounts = input.accounts.map((account) => account.trim());
  const recognizedProgram = programId === SOLANA_TOKEN_PROGRAM_ID ||
    programId === SOLANA_TOKEN_2022_PROGRAM_ID;

  const invalid = (summary: string, evidence: readonly string[] = []): SolanaTokenAuthorityCheck => ({
    kind: "invalid",
    riskLevel: recognizedProgram ? "low" : "unknown",
    isComplete: false,
    targetAddress: isSolanaPublicKey(accounts[0]) ? accounts[0] : null,
    delegateAddress: null,
    amount: null,
    summary,
    evidence
  });

  if (!recognizedProgram) {
    return {
      kind: "unknown",
      riskLevel: "low",
      isComplete: false,
      targetAddress: isSolanaPublicKey(accounts[0]) ? accounts[0] : null,
      delegateAddress: null,
      amount: null,
      summary: "这不是已识别的 SPL Token / Token-2022 程序调用。",
      evidence: [
        `Program ID：${programId || "未提供"}`,
        "其他 Solana 程序的权限模型不在此解析器范围内，不能视为安全。"
      ]
    };
  }

  if (!data || data.length === 0) {
    return invalid("Solana 指令数据无效；请提供 RPC 返回的 base58 instruction data。");
  }

  const tag = data[0];
  const tokenAccount = accounts[0] ?? null;
  const requireAccounts = (count: number): boolean =>
    accounts.length >= count && accounts.slice(0, count).every((account) => isSolanaPublicKey(account));

  if (tag === 4 || tag === 13) {
    const expectedLength = tag === 4 ? 9 : 10;
    const requiredAccountCount = tag === 4 ? 3 : 4;
    if (data.length !== expectedLength || !requireAccounts(requiredAccountCount)) {
      return invalid("SPL Token Approve 指令格式或账户列表不完整。");
    }
    const amount = readU64LittleEndian(data, 1);
    const delegate = accounts[tag === 4 ? 1 : 2] ?? null;
    if (amount === 0n) {
      return {
        kind: tag === 4 ? "spl-approve" : "spl-approve-checked",
        riskLevel: "low",
        isComplete: false,
        targetAddress: tokenAccount,
        delegateAddress: delegate,
        amount: "0",
        summary: "检测到零额度 SPL Token delegate 授权，本次未授予可转移额度。",
        evidence: [
          `Token account：${tokenAccount}`,
          `Delegate：${delegate}`,
          "仅解析本条指令，未读取账户当前 delegate 或链上余额。"
        ]
      };
    }
    const riskLevel = amount === (1n << 64n) - 1n ? "high" : "medium";
    return {
      kind: tag === 4 ? "spl-approve" : "spl-approve-checked",
      riskLevel,
      isComplete: false,
      targetAddress: tokenAccount,
      delegateAddress: delegate,
      amount: amount.toString(),
      summary: riskLevel === "high"
        ? "检测到 SPL Token 最大 u64 delegate 额度，授权对象可能转移该 Token account 中的代币。"
        : "检测到 SPL Token delegate 授权：指定 delegate 可在额度范围内转移该 Token account 的代币。",
      evidence: [
        `Token account：${tokenAccount}`,
        `Delegate：${delegate}`,
        `授权额度（token 最小单位）：${amount.toString()}`,
        tag === 13 ? `Mint：${accounts[1]}` : "Approve 指令未在本指令中提供 Mint 地址。",
        "尚未查询 mint 精度、账户余额、delegate 当前状态或交易模拟结果。"
      ]
    };
  }

  if (tag === 5) {
    if (data.length !== 1 || !requireAccounts(2)) {
      return invalid("SPL Token Revoke 指令格式或账户列表不完整。");
    }
    return {
      kind: "spl-revoke",
      riskLevel: "low",
      isComplete: false,
      targetAddress: tokenAccount,
      delegateAddress: null,
      amount: null,
      summary: "检测到 SPL Token Revoke：这段指令意图撤销该 Token account 的 delegate。",
      evidence: [
        `Token account：${tokenAccount}`,
        "仍需链上确认交易执行成功及账户当前授权状态。"
      ]
    };
  }

  if (tag === 6) {
    if (data.length < 3 || !requireAccounts(2)) {
      return invalid("SPL Token SetAuthority 指令格式或账户列表不完整。");
    }
    const authorityType = data[1] ?? -1;
    const option = data[2];
    if (option !== 0 && option !== 1) {
      return invalid("SetAuthority 的新权限选项编码无效。");
    }
    if ((option === 0 && data.length !== 3) || (option === 1 && data.length !== 35)) {
      return invalid("SetAuthority 的新权限公钥长度不正确。");
    }
    const authorityNames: Record<number, string> = {
      0: "MintTokens（增发代币权限）",
      1: "FreezeAccount（冻结账户权限）",
      2: "AccountOwner（Token account 所有者）",
      3: "CloseAccount（关闭账户权限）",
      8: "PermanentDelegate（Mint 级永久代理权限）"
    };
    const authorityName = authorityNames[authorityType];
    if (authorityType === 8 && programId !== SOLANA_TOKEN_2022_PROGRAM_ID) {
      return { kind: "unknown", riskLevel: "low", isComplete: false, targetAddress: tokenAccount, delegateAddress: null, amount: null, summary: "PermanentDelegate 只适用于 Token-2022；当前程序与权限类型不匹配。", evidence: ["未将不匹配的程序 / 指令组合解释为有效授权。"] };
    }
    if (!authorityName) {
      return {
        kind: "unknown",
        riskLevel: "low",
        isComplete: false,
        targetAddress: tokenAccount,
        delegateAddress: null,
        amount: null,
        summary: "检测到 SetAuthority，但权限类型属于当前未支持的 Token-2022 扩展或未知类型。",
        evidence: [
          `Authority type：${authorityType}`,
          "未能可靠判断影响范围，NOVA Shield 将其保留为未知风险。"
        ]
      };
    }

    const newAuthority = option === 1 ? encodeBase58(data.slice(3, 35)) : null;
    let riskLevel: ShieldRiskLevel;
    if (newAuthority === null) {
      riskLevel = authorityType === 2 ? "high" : "low";
    } else if (authorityType === 2 || authorityType === 8) {
      riskLevel = "critical";
    } else if (authorityType === 0 || authorityType === 1) {
      riskLevel = "high";
    } else {
      riskLevel = "medium";
    }

    return {
      kind: "spl-set-authority",
      riskLevel,
      isComplete: false,
      targetAddress: tokenAccount,
      delegateAddress: newAuthority,
      amount: null,
      summary: newAuthority
        ? `检测到 SetAuthority：正在把 ${authorityName} 更改为新的权限地址。`
        : `检测到 SetAuthority：正在移除 ${authorityName}。`,
      evidence: [
        `目标账户 / Mint：${tokenAccount}`,
        `权限类型：${authorityName}`,
        `新权限地址：${newAuthority ?? "None（移除权限）"}`,
        newAuthority && authorityType === 2
          ? "更换 Token account 所有者可把该账户控制权交给新地址。"
          : newAuthority && authorityType === 8
            ? "PermanentDelegate 是 Mint 级全局代理，可转移或销毁该 Mint 下任何 Token account 的代币，持有人无法在自己的 Token account 上自行撤销。"
            : "权限变更可能影响代币铸造、冻结、账户控制或关闭能力。",
        "尚未读取账户和 Mint 链上状态；请核实当前权限人和交易上下文。"
      ].filter((item): item is string => Boolean(item))
    };
  }

  return {
    kind: "unknown",
    riskLevel: "low",
    isComplete: false,
    targetAddress: isSolanaPublicKey(tokenAccount ?? undefined) ? tokenAccount : null,
    delegateAddress: null,
    amount: null,
    summary: "未识别此 SPL Token 指令，NOVA Shield 不会把未知操作判定为安全。",
    evidence: [
      `指令编号：${tag}`,
      programId === SOLANA_TOKEN_2022_PROGRAM_ID
        ? "Token-2022 扩展指令尚未全部覆盖，当前结果必须视为未知。"
        : "当前只识别 Approve、ApproveChecked、Revoke 和 SetAuthority。"
    ]
  };
}
