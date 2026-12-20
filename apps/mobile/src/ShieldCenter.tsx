import React, { useState } from "react";
import NovaButton from "./NovaButton";
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import {
  inspectEvmApprovalCall,
  inspectTokenIdentity,
  inspectTrc20ApprovalCall,
  inspectSolanaTokenInstruction,
  SOLANA_TOKEN_PROGRAM_ID,
  type SolanaTokenAuthorityCheck,
  assessIncomingTokenAuthenticity,
  fetchDexMarketEvidence,
  fetchOfficialTokenLiveVerification,
  fetchTetherOfficialLogoFingerprints,
  fetchTokenLogoFingerprint,
  type TokenNetwork,
  type TokenAuthenticityAssessment,
  type LiveTokenVerification,
  type ReceivedEvmTokenTransfer
} from "@nova/wallet-core";

type TokenResult = ReturnType<typeof inspectTokenIdentity>;
type EvmApprovalResult = ReturnType<typeof inspectEvmApprovalCall>;
type Trc20ApprovalResult = ReturnType<typeof inspectTrc20ApprovalCall>;
type SolanaResult = SolanaTokenAuthorityCheck;
type ReceivedTokenAlert = {
  readonly transfer: ReceivedEvmTokenTransfer;
  readonly assessment: TokenAuthenticityAssessment;
  readonly liveVerification: LiveTokenVerification | null;
};

const emerald = "#35DDAA";

function riskLabel(level: string): string {
  switch (level) {
    case "critical": return "严重风险";
    case "high": return "高风险";
    case "medium": return "需要谨慎";
    case "low": return "R1 普通安全提醒";
    default: return "R1 普通安全提醒 · 未知 / 未验证";
  }
}

function Evidence({ children }: { children: React.ReactNode }) {
  return <Text style={styles.evidence}>• {children}</Text>;
}

export default function ShieldCenter({ walletAddress, incomingTokenAlerts = [] }: { walletAddress: string; incomingTokenAlerts?: readonly ReceivedTokenAlert[] }) {
  const [chainId, setChainId] = useState("1");
  const [tokenAddress, setTokenAddress] = useState("");
  const [tokenResult, setTokenResult] = useState<TokenResult | null>(null);
  const [targetAddress, setTargetAddress] = useState("");
  const [calldata, setCalldata] = useState("");
  const [approvalResult, setApprovalResult] = useState<EvmApprovalResult | null>(null);

  const [tronTarget, setTronTarget] = useState("");
  const [tronCalldata, setTronCalldata] = useState("");
  const [tronResult, setTronResult] = useState<Trc20ApprovalResult | null>(null);

  const [solanaProgramId, setSolanaProgramId] = useState(SOLANA_TOKEN_PROGRAM_ID);
  const [solanaData, setSolanaData] = useState("");
  const [solanaAccounts, setSolanaAccounts] = useState("");
  const [solanaResult, setSolanaResult] = useState<SolanaResult | null>(null);

  const [assetNetwork, setAssetNetwork] = useState<TokenNetwork>("eip155:1");
  const [assetIdentity, setAssetIdentity] = useState("");
  const [assetName, setAssetName] = useState("");
  const [assetSymbol, setAssetSymbol] = useState("");
  const [assetAssessment, setAssetAssessment] = useState<TokenAuthenticityAssessment | null>(null);
  const [liveAssetVerification, setLiveAssetVerification] = useState<LiveTokenVerification | null>(null);
  const [assetCheckBusy, setAssetCheckBusy] = useState(false);

  function checkToken() {
    setTokenResult(inspectTokenIdentity({
      chainId: Number(chainId),
      contractAddress: tokenAddress
    }));
  }

  function checkApproval() {
    setApprovalResult(inspectEvmApprovalCall({
      targetAddress,
      calldata
    }));
  }

  function checkTrc20Approval() {
    setTronResult(inspectTrc20ApprovalCall({
      targetAddress: tronTarget,
      calldata: tronCalldata
    }));
  }

  function checkSolanaAuthority() {
    setSolanaResult(inspectSolanaTokenInstruction({
      programId: solanaProgramId,
      instructionData: solanaData,
      accounts: solanaAccounts.split(/[\\s,]+/).filter(Boolean)
    }));
  }

  async function checkReceivedToken() {
    if (!assetIdentity.trim()) {
      setAssetAssessment(assessIncomingTokenAuthenticity({ network: assetNetwork, identity: "" }));
      setLiveAssetVerification(null);
      return;
    }
    setAssetCheckBusy(true);
    setAssetAssessment(null);
    setLiveAssetVerification(null);
    try {
      const dex = await fetchDexMarketEvidence(assetNetwork, assetIdentity.trim());
      const logoSha256 = dex?.logoUrl ? await fetchTokenLogoFingerprint(dex.logoUrl) : undefined;
      const officialLogoSha256s = dex?.logoUrl ? await fetchTetherOfficialLogoFingerprints() : [];
      const assessment = assessIncomingTokenAuthenticity({
        network: assetNetwork,
        identity: assetIdentity.trim(),
        ...(assetName.trim() ? { name: assetName.trim() } : {}),
        ...(assetSymbol.trim() ? { symbol: assetSymbol.trim() } : {}),
        ...(logoSha256 ? { logoSha256 } : {}),
        ...(officialLogoSha256s.length ? { officialLogoSha256s } : {}),
        ...(dex ? { dex } : {})
      });
      setAssetAssessment(assessment);
      if (assessment.status === "official-address-match") {
        setLiveAssetVerification(await fetchOfficialTokenLiveVerification({
          network: assetNetwork,
          identity: assetIdentity.trim()
        }));
      }
    } catch {
      setAssetAssessment(assessIncomingTokenAuthenticity({
        network: assetNetwork,
        identity: assetIdentity.trim(),
        ...(assetName.trim() ? { name: assetName.trim() } : {}),
        ...(assetSymbol.trim() ? { symbol: assetSymbol.trim() } : {})
      }));
    } finally {
      setAssetCheckBusy(false);
    }
  }

  const field = (
    value: string,
    onChangeText: (value: string) => void,
    placeholder: string,
    multiline = false,
    keyboardType: "default" | "numeric" = "default"
  ) => (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor="#78998B"
      autoCapitalize="none"
      autoCorrect={false}
      keyboardType={keyboardType}
      multiline={multiline}
      textAlignVertical={multiline ? "top" : "center"}
      style={[styles.input, multiline && styles.multiline]}
    />
  );

  const action = (label: string, onPress: () => void) => (
    <NovaButton label={label} onPress={onPress} variant="primary" />
  );

  return (
    <View style={styles.container}>
      <View style={styles.headerCard}>
        <Text style={styles.eyebrow}>NOVA SHIELD · MULTI-CHAIN</Text>
        <Text style={styles.title}>授权风险检查中心</Text>
        <Text style={styles.copy}>覆盖 EVM、TRON 与 Solana 常见代币授权。当前为设备本地解析工具，不会上传你输入的地址或交易数据。</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>收到的 Token · 自动检查</Text>
        <Text style={styles.copy}>{walletAddress ? "Ethereum 钱包已连接。NOVA 正在前台定期扫描发给此地址的 ERC-20 Transfer 事件。" : "请先创建、导入或解锁 EVM 钱包，才能监测发给你的 Token。"}</Text>
        {walletAddress ? <Text selectable style={styles.mono}>监测地址：{walletAddress}</Text> : null}
        {incomingTokenAlerts.length === 0 ? <Text style={styles.hint}>暂未发现新的 ERC-20 收币记录。应用打开期间每 20 秒查询一次；离线或应用被系统暂停期间不会保证实时通知。</Text> : null}
        {incomingTokenAlerts.map((item, index) => (
          <View key={item.transfer.transactionHash + ":" + item.transfer.tokenAddress} style={styles.result}>
            <Text style={styles.resultTitle}>{item.assessment.title}</Text>
            <Text style={styles.risk}>风险状态：{riskLabel(item.assessment.riskLevel)}</Text>
            <Text selectable style={styles.mono}>Token 合约：{item.transfer.tokenAddress}</Text>
            <Text style={styles.evidence}>交易：{item.transfer.transactionHash}</Text>
            <Text style={styles.copy}>{item.assessment.summary}</Text>
            {item.assessment.evidence.slice(0, 5).map((evidence, evidenceIndex) => <Evidence key={evidenceIndex}>{evidence}</Evidence>)}
            {item.liveVerification ? <View style={styles.liveResult}><Text style={styles.resultTitle}>{item.liveVerification.title}</Text><Text style={styles.copy}>{item.liveVerification.summary}</Text></View> : null}
          </View>
        ))}
        <Text style={styles.warningText}>当前自动收币监听先接入 Ethereum ERC-20。TRON / Solana 官方地址核验及授权解析已在 Shield 中；对应链的自动收币监听要等这些链的 NOVA 钱包地址接入后才能启用。监测仅在应用前台运行，不等同系统级推送。</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>00 · Token Authenticity Guard / 假币识别</Text>
        <Text style={styles.copy}>收到代币时，以网络 + 官方合约地址 / Mint 地址核对发行方。名称、Symbol、Logo、DEX 池和接近 $1 的价格都不能单独证明它是真的。</Text>
        <View style={styles.programRow}>
          <TouchableOpacity accessibilityRole="button" activeOpacity={0.82} onPress={() => setAssetNetwork("eip155:1")} style={[styles.programButton, assetNetwork === "eip155:1" && styles.programButtonActive]}><Text style={styles.programButtonText}>Ethereum</Text></TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" activeOpacity={0.82} onPress={() => setAssetNetwork("tron:mainnet")} style={[styles.programButton, assetNetwork === "tron:mainnet" && styles.programButtonActive]}><Text style={styles.programButtonText}>TRON</Text></TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" activeOpacity={0.82} onPress={() => setAssetNetwork("solana:mainnet")} style={[styles.programButton, assetNetwork === "solana:mainnet" && styles.programButtonActive]}><Text style={styles.programButtonText}>Solana</Text></TouchableOpacity>
        </View>
        {field(assetIdentity, setAssetIdentity, assetNetwork === "eip155:1" ? "Token 合约地址（0x...）" : assetNetwork === "tron:mainnet" ? "TRC-20 合约地址（T...）" : "Solana Mint 地址（Base58）")}
        {field(assetName, setAssetName, "代币名称（可选，例如 Tether USD）")}
        {field(assetSymbol, setAssetSymbol, "代币 Symbol（可选，例如 USDT）")}
        {action(assetCheckBusy ? "正在核验…" : "检查收到的 Token", checkReceivedToken)}
        {assetAssessment && (
          <View style={styles.result}>
            <Text style={styles.resultTitle}>{assetAssessment.title}</Text>
            <Text style={styles.risk}>风险级别：{riskLabel(assetAssessment.riskLevel)}</Text>
            <Text style={styles.resultTitle}>{assetAssessment.summary}</Text>
            {assetAssessment.canonicalIdentity && <Text selectable style={styles.mono}>官方地址：{assetAssessment.canonicalIdentity}</Text>}
            {assetAssessment.sourceUrl && <Text selectable style={styles.mono}>官方来源：{assetAssessment.sourceUrl}</Text>}
            {assetAssessment.evidence.map((item, index) => <Evidence key={index}>{item}</Evidence>)}
            {liveAssetVerification && (
              <View style={styles.liveResult}>
                <Text style={styles.resultTitle}>{liveAssetVerification.title}</Text>
                <Text style={styles.risk}>链上核验：{riskLabel(liveAssetVerification.riskLevel)}</Text>
                <Text style={styles.copy}>{liveAssetVerification.summary}</Text>
                {liveAssetVerification.evidence.map((item, index) => <Evidence key={index}>{item}</Evidence>)}
              </View>
            )}
            <Text style={styles.warningText}>DEX 池数量、流动性和价格只作市场线索，不参与正版认定。未收录的代币显示“未验证”，不会直接断言它是诈骗币。</Text>
          </View>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>01 · EVM / ERC-20</Text>
        <Text style={styles.copy}>按 chain ID + 合约地址识别 Token；解析 ERC-20 approve 和 NFT setApprovalForAll 授权数据。</Text>
        {field(chainId, setChainId, "EVM Chain ID，例如 Ethereum 主网 1", false, "numeric")}
        {field(tokenAddress, setTokenAddress, "Token 合约地址（0x...）")}
        {action("检查 Token 身份格式", checkToken)}
        {tokenResult && (
          <View style={styles.result}>
            <Text style={styles.resultTitle}>{tokenResult.status === "format-valid" ? "身份格式已确认" : "输入无效"}</Text>
            <Text style={styles.risk}>风险状态：{riskLabel(tokenResult.riskLevel)}</Text>
            {tokenResult.identityKey && <Text selectable style={styles.mono}>{tokenResult.identityKey}</Text>}
            {tokenResult.evidence.map((item, index) => <Evidence key={index}>{item}</Evidence>)}
            <Text style={styles.warningText}>格式有效不代表 Token 可信，尚未验证链上代码、发行方或风险情报。</Text>
          </View>
        )}
        {field(targetAddress, setTargetAddress, "授权目标 Token / NFT 合约地址（0x...）")}
        {field(calldata, setCalldata, "粘贴 EVM calldata（0x...）", true)}
        {action("解析 ERC-20 / NFT 授权", checkApproval)}
        {approvalResult && (
          <View style={styles.result}>
            <Text style={styles.resultTitle}>{approvalResult.summary}</Text>
            <Text style={styles.risk}>风险级别：{riskLabel(approvalResult.riskLevel)}</Text>
            <Evidence>检查类型：{approvalResult.kind}</Evidence>
            {approvalResult.spenderAddress && <Text selectable style={styles.mono}>授权对象：{approvalResult.spenderAddress}</Text>}
            {approvalResult.allowance !== null && <Evidence>授权额度：{approvalResult.allowance}</Evidence>}
            {approvalResult.evidence.map((item, index) => <Evidence key={index}>{item}</Evidence>)}
          </View>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>02 · TRON / TRC-20</Text>
        <Text style={styles.copy}>解析 TRC-20 approve、increaseAllowance、decreaseAllowance。spender 会按 TRON 41 前缀十六进制地址显示。</Text>
        {field(tronTarget, setTronTarget, "TRC-20 合约地址（T... 或 41...）")}
        {field(tronCalldata, setTronCalldata, "粘贴 TRON TriggerSmartContract 的 data（0x...）", true)}
        {action("解析 TRC-20 授权", checkTrc20Approval)}
        {tronResult && (
          <View style={styles.result}>
            <Text style={styles.resultTitle}>{tronResult.summary}</Text>
            <Text style={styles.risk}>风险级别：{riskLabel(tronResult.riskLevel)}</Text>
            <Evidence>检查类型：{tronResult.kind}</Evidence>
            {tronResult.spenderAddress && <Text selectable style={styles.mono}>授权对象（TRON hex）：{tronResult.spenderAddress}</Text>}
            {tronResult.allowance !== null && <Evidence>额度参数：{tronResult.allowance}</Evidence>}
            {tronResult.evidence.map((item, index) => <Evidence key={index}>{item}</Evidence>)}
            <Text style={styles.warningText}>仅解析所提供的交易 data；未读取链上当前 allowance、合约身份或交易模拟结果。</Text>
          </View>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>03 · Solana / SPL Token</Text>
        <Text style={styles.copy}>识别 SPL Token 与 Token-2022 的 Approve、ApproveChecked、Revoke、SetAuthority；Token-2022 的 PermanentDelegate 权限转移会标为严重风险。Solana RPC 原始 instruction data 使用 Base58 编码。</Text>
        <View style={styles.programRow}>
          <TouchableOpacity accessibilityRole="button" activeOpacity={0.82} onPress={() => setSolanaProgramId(SOLANA_TOKEN_PROGRAM_ID)} style={[styles.programButton, solanaProgramId === SOLANA_TOKEN_PROGRAM_ID && styles.programButtonActive]}><Text style={styles.programButtonText}>SPL Token</Text></TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" activeOpacity={0.82} onPress={() => setSolanaProgramId("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb")} style={[styles.programButton, solanaProgramId === "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb" && styles.programButtonActive]}><Text style={styles.programButtonText}>Token-2022</Text></TouchableOpacity>
        </View>
        {field(solanaData, setSolanaData, "instruction data（Base58）")}
        {field(solanaAccounts, setSolanaAccounts, "按指令账户顺序输入 Public Keys，以逗号或空格分隔", true)}
        <Text style={styles.hint}>Approve：source, delegate, owner。ApproveChecked：source, mint, delegate, owner。Revoke：source, owner。SetAuthority：目标账户 / Mint, 当前 authority。</Text>
        {action("解析 Solana 授权 / 权限变更", checkSolanaAuthority)}
        {solanaResult && (
          <View style={styles.result}>
            <Text style={styles.resultTitle}>{solanaResult.summary}</Text>
            <Text style={styles.risk}>风险级别：{riskLabel(solanaResult.riskLevel)}</Text>
            <Evidence>检查类型：{solanaResult.kind}</Evidence>
            {solanaResult.targetAddress && <Text selectable style={styles.mono}>目标 Token Account / Mint：{solanaResult.targetAddress}</Text>}
            {solanaResult.delegateAddress && <Text selectable style={styles.mono}>Delegate / 新权限地址：{solanaResult.delegateAddress}</Text>}
            {solanaResult.amount !== null && <Evidence>授权额度：{solanaResult.amount}</Evidence>}
            {solanaResult.evidence.map((item, index) => <Evidence key={index}>{item}</Evidence>)}
            <Text style={styles.warningText}>尚未查询链上当前余额、Mint 精度或权限状态。Token-2022 扩展及其他 Solana 程序未完全覆盖，未知调用不会被判为安全。</Text>
          </View>
        )}
      </View>

      <View style={styles.footerCard}>
        <Text style={styles.sectionTitle}>检测范围说明</Text>
        <Text style={styles.copy}>当前本地检查覆盖 EVM ERC-20 / NFT 授权、TRC-20 常见额度授权，以及 Solana SPL Token delegate 与基础 SetAuthority 权限变更。</Text>
        <Text style={styles.copy}>实时授权列表同步、撤销交易、链上风险情报、交易模拟，以及在钱包实际签名前自动拦截，仍需接入相应链节点和签名流程。</Text>
        <Text style={styles.warningText}>检查结果不是安全审计。请不要仅凭本地解析结果批准未知授权或存入真实资产。</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 14, paddingBottom: 8 },
  headerCard: { padding: 21, borderRadius: 22, borderWidth: 1, borderColor: "#1B6347", backgroundColor: "#08291D", gap: 10, shadowColor: "#000000", shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.22, shadowRadius: 12, elevation: 4 },
  eyebrow: { color: emerald, fontSize: 10, letterSpacing: 1.7, fontWeight: "800" },
  title: { color: "#E9FFF8", fontSize: 25, fontWeight: "800" },
  copy: { color: "#9BB8AC", fontSize: 12, lineHeight: 19 },
  card: { padding: 17, borderRadius: 20, borderWidth: 1, borderColor: "#1B4935", backgroundColor: "#0A2118", gap: 12, shadowColor: "#000000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.18, shadowRadius: 9, elevation: 2 },
  sectionTitle: { color: "#E8FFF6", fontSize: 16, fontWeight: "800" },
  input: { minHeight: 50, borderWidth: 1, borderColor: "#286047", borderRadius: 14, color: "#E9FFF8", paddingHorizontal: 14, backgroundColor: "#061A12", fontSize: 13 },
  multiline: { minHeight: 100, paddingTop: 12, textAlignVertical: "top" },
  button: { minHeight: 46, borderRadius: 12, backgroundColor: "#0B9A70", alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  buttonText: { color: "#032017", fontWeight: "800", fontSize: 13 },
  result: { padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "#27664E", backgroundColor: "#061B13", gap: 7 },
  liveResult: { marginTop: 8, padding: 10, borderRadius: 10, backgroundColor: "#082B20", borderWidth: 1, borderColor: "#1A634A", gap: 6 },
  resultTitle: { color: "#E9FFF8", fontSize: 13, lineHeight: 19, fontWeight: "800" },
  risk: { color: "#F0D58A", fontSize: 12, fontWeight: "700" },
  evidence: { color: "#B2CFC2", fontSize: 11, lineHeight: 17 },
  mono: { color: "#7FE3BD", fontSize: 11, lineHeight: 17 },
  programRow: { flexDirection: "row", gap: 8 },
  programButton: { flex: 1, borderWidth: 1, borderColor: "#286047", borderRadius: 13, paddingVertical: 12, alignItems: "center", backgroundColor: "#071D14" },
  programButtonActive: { backgroundColor: "#0D4933", borderColor: "#49D8A4", shadowColor: "#15B981", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.18, shadowRadius: 5, elevation: 2 },
  programButtonText: { color: "#B8E9D7", fontSize: 11, fontWeight: "700" },
  hint: { color: "#7FA594", fontSize: 10, lineHeight: 16 },
  warningText: { color: "#E9C66A", fontSize: 11, lineHeight: 17, marginTop: 3 },
  footerCard: { padding: 17, borderRadius: 20, borderWidth: 1, borderColor: "#65572F", backgroundColor: "#201F14", gap: 10 }
});
