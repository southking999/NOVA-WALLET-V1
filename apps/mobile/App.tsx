import "./src/crypto-polyfill";
import React, { useEffect, useRef, useState } from "react";
import WalletOnboarding from "./src/WalletOnboarding";
import EvmSendFlow from "./src/EvmSendFlow";
import ShieldCenter from "./src/ShieldCenter";
import ReceiveCenter from "./src/ReceiveCenter";
import ActivityCenter from "./src/ActivityCenter";
import TronSendFlow from "./src/TronSendFlow";
import NovaButton from "./src/NovaButton";
import {
  assessIncomingTokenAuthenticity,
  fetchDexMarketEvidence,
  fetchEvmTokenMetadata,
  fetchOfficialTokenLiveVerification,
  fetchTetherOfficialLogoFingerprints,
  fetchTokenLogoFingerprint,
  scanRecentEvmTokenTransfers,
  fetchEvmAccountSnapshot,
  formatEvmNativeBalance,
  EVM_NETWORKS,
  NOVA_MAINNET_CHAIN_TARGETS,
  type NovaAssetSymbol,
  type EvmNetworkId,
  type EvmAccountSnapshot,
  type IncomingTokenIdentity,
  type TokenAuthenticityAssessment,
  type LiveTokenVerification,
  type ReceivedEvmTokenTransfer
} from "@nova/wallet-core";
import { SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { loadEncryptedSecret, loadRecoveryPhraseBackupConfirmed } from "./src/secure-vault-storage";

type Tab = "Home" | "Wallet" | "Send" | "Receive" | "Activity" | "Assets" | "Shield" | "Settings" | "TronSend";
type BackupStatus = "checking" | "none" | "pending" | "confirmed" | "unknown";

const emerald = "#12D6A0";

type ReceivedTokenAlert = {
  readonly transfer: ReceivedEvmTokenTransfer;
  readonly assessment: TokenAuthenticityAssessment;
  readonly liveVerification: LiveTokenVerification | null;
};

let tetherLogoFingerprintsCache: Promise<readonly string[]> | null = null;

function loadTetherLogoFingerprints(): Promise<readonly string[]> {
  if (!tetherLogoFingerprintsCache) {
    tetherLogoFingerprintsCache = fetchTetherOfficialLogoFingerprints().catch(() => []);
  }
  return tetherLogoFingerprintsCache;
}

const chainPresentation: Record<NovaAssetSymbol, { name: string; color: string; amount: string }> = {
  BTC: { name: "Bitcoin Mainnet", color: "#E5A33A", amount: "Native module selected · NOVA verification pending" },
  ETH: { name: "Ethereum Mainnet", color: "#627EEA", amount: "Native ETH transfer flow integrated · awaiting acceptance" },
  BNB: { name: "BNB Smart Chain Mainnet", color: "#F0B90B", amount: "Native BNB transfer flow integrated · awaiting acceptance" },
  TRX: { name: "TRON Mainnet", color: "#E84142", amount: "Native module selected · NOVA verification pending" },
  XRP: { name: "XRP Ledger Mainnet", color: "#2A7DE1", amount: "Native module selected · NOVA verification pending" },
  SOL: { name: "Solana Mainnet", color: "#8A6BE8", amount: "Native module selected · NOVA verification pending" },
  XLM: { name: "Stellar Public Network", color: "#7AA8FF", amount: "原生模块验证待完成" }
};

const chains = NOVA_MAINNET_CHAIN_TARGETS.map((chain) => ({
  symbol: chain.symbol,
  ...chainPresentation[chain.symbol]
}));

function Action({ label, onPress, primary = false, disabled = false }: { label: string; onPress: () => void; primary?: boolean; disabled?: boolean }) {
  return <NovaButton label={label} onPress={onPress} variant={primary ? "primary" : "secondary"} disabled={disabled} />;
}

function QuickCircle({ glyph, label, disabled = false, onPress }: { glyph: string; label: string; disabled?: boolean; onPress?: () => void }) {
  return (
    <TouchableOpacity accessibilityRole="button" disabled={disabled} activeOpacity={0.8} onPress={onPress} style={[styles.quickCircle, disabled && styles.quickCircleDisabled]}>
      <View style={styles.quickCircleIcon}><Text style={styles.quickCircleGlyph}>{glyph}</Text></View>
      <Text style={styles.quickCircleLabel}>{label}</Text>
    </TouchableOpacity>
  );
}


export default function App() {
  const [tab, setTab] = useState<Tab>("Home");
  const tabRef = useRef<Tab>("Home");

  useEffect(() => { tabRef.current = tab; }, [tab]);
  const [notice, setNotice] = useState("NOVA is an early development preview. Do not use real funds.");
  const [walletAddress, setWalletAddress] = useState("");
  const [receivedTokenAlerts, setReceivedTokenAlerts] = useState<ReceivedTokenAlert[]>([]);
  const [backupStatus, setBackupStatus] = useState<BackupStatus>("checking");
  const [backupRequestId, setBackupRequestId] = useState(0);
  const [evmNetwork, setEvmNetwork] = useState<EvmNetworkId>("ethereum-mainnet");
  const [evmSnapshot, setEvmSnapshot] = useState<EvmAccountSnapshot | null>(null);
  const [evmReadStatus, setEvmReadStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const vault = await loadEncryptedSecret();
        if (!active) return;
        if (!vault) {
          setBackupStatus("none");
          return;
        }
        const confirmed = await loadRecoveryPhraseBackupConfirmed();
        if (active) setBackupStatus(confirmed ? "confirmed" : "pending");
      } catch {
        if (active) setBackupStatus("unknown");
      }
    })();
    return () => { active = false; };
  }, []);

  function handleBackupStatusChange(confirmed: boolean | null) {
    setBackupStatus(confirmed === null ? "none" : confirmed ? "confirmed" : "pending");
  }

  useEffect(() => {
    if (!walletAddress) {
      setEvmSnapshot(null);
      setEvmReadStatus("idle");
      return;
    }
    let active = true;
    let refreshing = false;
    const loadAccount = async () => {
      if (!active || refreshing) return;
      refreshing = true;
      setEvmReadStatus("loading");
      try {
        const snapshot = await fetchEvmAccountSnapshot({ network: evmNetwork, address: walletAddress });
        if (!active) return;
        setEvmSnapshot(snapshot);
        setEvmReadStatus("ready");
      } catch {
        if (!active) return;
        setEvmSnapshot(null);
        setEvmReadStatus("error");
      } finally {
        refreshing = false;
      }
    };
    void loadAccount();
    const interval = setInterval(() => { void loadAccount(); }, 45_000);
    return () => { active = false; clearInterval(interval); };
  }, [walletAddress, evmNetwork]);

  function openBackupFlow() {
    setBackupRequestId((previous) => previous + 1);
    setTab("Wallet");
  }

  useEffect(() => {
    // Keep one scanner instance; pause each poll while the Wallet tab is open.
    if (!walletAddress) return;
    let stopped = false;
    let scanning = false;
    let nextBlock: number | undefined;
    const seen = new Set<string>();

    const scan = async () => {
      if (stopped || scanning || tabRef.current === "Wallet") return;
      scanning = true;
      try {
        const batch = await scanRecentEvmTokenTransfers({
          ownerAddress: walletAddress,
          ...(nextBlock !== undefined ? { fromBlock: nextBlock } : {}),
          maxInitialBlocks: 200
        });

        for (const transfer of batch.transfers) {
          const eventKey = `${transfer.transactionHash}:${transfer.logIndex}`;
          if (seen.has(eventKey)) continue;
          seen.add(eventKey);

          let metadata: { name?: string; symbol?: string; decimals?: number } = {};
          try {
            metadata = await fetchEvmTokenMetadata(transfer.tokenAddress);
          } catch {
            // Missing metadata is not treated as safe or as a counterfeit verdict.
          }

          const dex = await fetchDexMarketEvidence("eip155:1", transfer.tokenAddress);
          let logoSha256: string | undefined;
          let officialLogoSha256s: readonly string[] = [];
          if (dex?.logoUrl) {
            logoSha256 = await fetchTokenLogoFingerprint(dex.logoUrl);
            officialLogoSha256s = await loadTetherLogoFingerprints();
          }

          const tokenInput: IncomingTokenIdentity = {
            network: "eip155:1",
            identity: transfer.tokenAddress,
            ...(metadata.name ? { name: metadata.name } : dex?.tokenName ? { name: dex.tokenName } : {}),
            ...(metadata.symbol ? { symbol: metadata.symbol } : dex?.tokenSymbol ? { symbol: dex.tokenSymbol } : {}),
            ...(logoSha256 ? { logoSha256 } : {}),
            ...(officialLogoSha256s.length ? { officialLogoSha256s } : {}),
            ...(dex ? { dex } : {})
          };
          const assessment = assessIncomingTokenAuthenticity(tokenInput);
          const liveVerification = assessment.status === "official-address-match"
            ? await fetchOfficialTokenLiveVerification({
                network: "eip155:1",
                identity: transfer.tokenAddress
              })
            : null;

          if (stopped) return;
          setReceivedTokenAlerts((previous) => [
            {
              transfer,
              assessment,
              liveVerification
            },
            ...previous.filter((item) =>
              !(item.transfer.transactionHash === transfer.transactionHash &&
                item.transfer.logIndex === transfer.logIndex)
            )
          ].slice(0, 20));

          if (assessment.status === "impersonation-suspected") {
            setNotice(`NOVA Shield 警告：收到疑似仿冒 ${metadata.symbol ?? dex?.tokenSymbol ?? "Token"}，请勿使用或转出，先检查 Shield。`);
          } else if (assessment.status === "official-address-match" &&
                     liveVerification?.status !== "verified-live") {
            setNotice("收到官方地址匹配的 Token，但实时链上核验未完成；请在 Shield 查看状态。");
          } else if (assessment.status === "official-address-match") {
            setNotice("NOVA Shield：收到的官方资产地址与实时链上核验均通过。");
          } else {
            setNotice("收到一个尚未收录的 Token。NOVA Shield 已将其标记为未验证，请先核对发行方地址。");
          }
        }

        nextBlock = batch.latestBlock + 1;
      } catch {
        if (!stopped) setNotice("NOVA Shield 收币监测暂时无法连接 Ethereum RPC；监测恢复前不会显示安全确认。");
      } finally {
        scanning = false;
      }
    };

    void scan();
    const interval = setInterval(() => { void scan(); }, 20_000);
    return () => {
      stopped = true;
      clearInterval(interval);
    };
  }, [walletAddress]);

  const renderHome = () => (
    <>
      {backupStatus === "pending" && (
        <View style={styles.backupReminder}>
          <Text style={styles.backupReminderTitle}>安全提醒 · 助记词尚未确认备份</Text>
          <Text style={styles.muted}>请尽快在离线环境完成助记词备份。若设备丢失、损坏或应用数据被清除，你可能无法恢复钱包。</Text>
          <Action label="现在进行安全备份" onPress={openBackupFlow} primary />
        </View>
      )}
      {backupStatus === "unknown" && (
        <View style={styles.backupReminder}>
          <Text style={styles.backupReminderTitle}>无法确认助记词备份状态</Text>
          <Text style={styles.muted}>本机安全存储暂时无法读取。NOVA 不会把未知状态显示为已备份，请进入钱包检查。</Text>
          <Action label="检查钱包状态" onPress={() => setTab("Wallet")} primary />
        </View>
      )}
      {receivedTokenAlerts[0] ? (
        <View style={[styles.receivedAlert, receivedTokenAlerts[0].assessment.status === "impersonation-suspected" && styles.receivedAlertHigh]}>
          <Text style={styles.receivedAlertTitle}>
            {receivedTokenAlerts[0].assessment.status === "impersonation-suspected"
              ? "NOVA SHIELD · 疑似仿冒 Token"
              : receivedTokenAlerts[0].assessment.status === "official-address-match"
                ? (receivedTokenAlerts[0].liveVerification?.status === "verified-live" ? "NOVA SHIELD · 官方地址实时核验通过" : "NOVA SHIELD · 官方地址匹配，等待实时确认")
                : "NOVA SHIELD · 收到未验证 Token"}
          </Text>
          <Text style={styles.muted}>{receivedTokenAlerts[0].assessment.summary}</Text>
          <Action label="查看收币检测详情" onPress={() => setTab("Shield")} primary />
        </View>
      ) : null}
      <View style={styles.portfolioHero}>
        <View style={styles.portfolioTop}>
          <Text style={styles.eyebrow}>NOVA WALLET · 多链资产总览</Text>
          <View style={styles.portfolioLive}><View style={styles.liveDot} /><Text style={styles.portfolioLiveText}>MAINNET</Text></View>
        </View>
        <Text style={styles.portfolioLabel}>总资产估值 (USD)</Text>
        <Text style={styles.portfolioBalance}>— — —</Text>
        <Text style={styles.portfolioSub}>等待七链资产与实时价格接入，不展示模拟余额</Text>
        <View style={styles.portfolioWave}><View style={styles.waveLine} /><View style={[styles.waveLine, styles.waveLineSecond]} /></View>
        <View style={styles.portfolioGlow} />
      </View>
      <View style={styles.quickGrid}>
        <QuickCircle glyph="↗" label="发送" disabled={!walletAddress} onPress={() => setTab("Send")} />
        <QuickCircle glyph="↓" label="接收" onPress={() => setTab("Receive")} />
        <QuickCircle glyph="T" label="TRX" disabled={!walletAddress} onPress={() => setTab("TronSend")} />
        <QuickCircle glyph="•••" label="更多" onPress={() => setTab("Settings")} />
      </View>
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardLabel}>{EVM_NETWORKS[evmNetwork].label.toUpperCase()} · 只读数据</Text>
          <Text style={styles.liveTag}>REAL NETWORK</Text>
        </View>
        <Text style={styles.balance}>{!walletAddress ? "— — —" : evmReadStatus === "ready" && evmSnapshot ? formatEvmNativeBalance(evmSnapshot.balanceWei) + " " + EVM_NETWORKS[evmNetwork].currencySymbol : evmReadStatus === "loading" ? "读取中…" : "暂不可用"}</Text>
        <Text style={styles.muted}>{!walletAddress ? "创建或导入本地钱包后显示所选 EVM 主网的真实余额。" : evmReadStatus === "ready" && evmSnapshot ? "區塊 " + evmSnapshot.blockNumber.toString() + " · RPC 一致性 " + evmSnapshot.agreeingEndpoints + "/" + evmSnapshot.configuredEndpoints : evmReadStatus === "error" ? "RPC 无法连接或网络身份验证失败，不会猜测余额。" : "正在连接 " + EVM_NETWORKS[evmNetwork].label + "…"}</Text>
        {walletAddress ? <Text selectable style={styles.accountAddress}>{walletAddress}</Text> : null}
      </View>
      <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>七鏈主網目標</Text><Text style={styles.muted}>ETH / BNB 當前只讀 · 其他鏈驗證中</Text></View>
      {chains.map((chain) => <View style={styles.chain} key={chain.symbol}><View style={[styles.coin, { backgroundColor: chain.color }]}><Text style={styles.coinText}>{chain.symbol.slice(0, 1)}</Text></View><View style={styles.chainInfo}><Text style={styles.chainName}>{chain.name}</Text><Text style={styles.mutedSmall}>{chain.amount}</Text></View><Text style={styles.chevron}>›</Text></View>)}
      <View style={styles.card}><View style={styles.rowBetween}><Text style={styles.sectionTitle}>NOVA Shield</Text><Text style={styles.liveTag}>PROTECTION</Text></View><Text style={styles.muted}>Security checks and transaction risk warnings, designed to help you stay in control.</Text><Action label="Open security center" onPress={() => setTab("Shield")} /></View>
    </>
  );

  const renderAssets = () => (
    <View style={styles.card}>
      <Text style={styles.sectionTitle}>EVM Assets</Text>
      <Text style={styles.muted}>本页可读取 Ethereum 与 BNB Smart Chain 主网原生余额。发送页已接入 ETH / BNB 原生币交易准备、本地签名和广播流程，仍处于开发预览验收阶段。</Text>
      <View style={styles.networkPicker}>
        {(["ethereum-mainnet", "bsc-mainnet"] as EvmNetworkId[]).map((id) => {
          const selected = evmNetwork === id;
          const config = EVM_NETWORKS[id];
          return (
            <TouchableOpacity
              key={id}
              activeOpacity={0.82}
              onPress={() => setEvmNetwork(id)}
              style={[styles.networkChoice, selected && styles.networkChoiceActive]}
            >
              <Text style={[styles.networkChoiceTitle, selected && styles.networkChoiceTitleActive]}>
                {config.label}
              </Text>
              <Text style={styles.networkChoiceMeta}>真实主网 · {config.currencySymbol} · Chain ID {config.chainId}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <View style={styles.mainnetWarning}>
        <Text style={styles.mainnetWarningTitle}>{EVM_NETWORKS[evmNetwork].label} · 真实资产网络</Text>
        <Text style={styles.mainnetWarningText}>当前仅 ETH / BNB 原生币转账流程已接入开发预览。尚未完成真机、独立安全审查及商业上线验收；请勿向此预览版本存入真钱。</Text>
      </View>
      <View style={styles.balancePanel}>
        <Text style={styles.cardLabel}>{EVM_NETWORKS[evmNetwork].label.toUpperCase()} · {EVM_NETWORKS[evmNetwork].currencySymbol}</Text>
        <Text style={styles.balance}>{!walletAddress ? "— — —" : evmReadStatus === "ready" && evmSnapshot ? formatEvmNativeBalance(evmSnapshot.balanceWei) : evmReadStatus === "loading" ? "Loading…" : "Unavailable"}</Text>
        <Text style={styles.muted}>{evmReadStatus === "ready" && evmSnapshot ? "Latest block " + evmSnapshot.blockNumber.toString() + " · RPC quorum " + evmSnapshot.agreeingEndpoints + "/" + evmSnapshot.configuredEndpoints : evmReadStatus === "error" ? "Network connection / chain verification failed." : walletAddress ? "Reading chain data…" : "Create or import an EVM wallet first."}</Text>
      </View>
      <Text style={styles.addressLabel}>YOUR EVM ADDRESS</Text>
      {walletAddress ? <Text selectable style={styles.accountAddress}>{walletAddress}</Text> : <Text style={styles.muted}>No wallet connected</Text>}
      <Text style={styles.hint}>收款二维码、复制地址与链专属支付链接已独立放在“接收”页面。</Text>
      <View style={styles.row}>
        <Action label="打开收款二维码" onPress={() => setTab("Receive")} primary />
        <Action label="查看交易记录" onPress={() => setTab("Activity")} />
      </View>
      <View style={styles.row}><Action label="Back to home" onPress={() => setTab("Home")} /></View>
    </View>
  );
  const renderSend = () => <EvmSendFlow walletAddress={walletAddress} onClose={() => setTab("Home")} />;
  const renderTronSend = () => <TronSendFlow onClose={() => setTab("Home")} />;
  const renderReceive = () => <ReceiveCenter
    walletAddress={walletAddress}
    network={evmNetwork}
    onNetworkChange={setEvmNetwork}
    onClose={() => setTab("Home")}
  />;
  const renderActivity = () => <ActivityCenter />;

  const renderSettings = () => <View style={styles.card}><Text style={styles.sectionTitle}>Settings</Text><Text style={styles.muted}>NOVA Wallet · Android preview</Text><View style={styles.securityRow}><Text style={styles.securityTitle}>App version</Text><Text style={styles.muted}>0.1.0</Text></View><View style={styles.securityRow}><Text style={styles.securityTitle}>Theme</Text><Text style={styles.muted}>Deep Emerald</Text></View><View style={styles.securityRow}><Text style={styles.securityTitle}>Recovery phrase backup</Text><Text style={styles.status}>{backupStatus === "confirmed" ? "Confirmed" : backupStatus === "pending" ? "Not confirmed" : backupStatus === "none" ? "No wallet" : "Unknown"}</Text></View>{backupStatus === "pending" && <Action label="Back up recovery phrase" onPress={openBackupFlow} primary />}<Text style={styles.footnote}>NOVA will never ask you to share your recovery phrase or private key. The phrase is not sent to NOVA servers.</Text></View>;

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor="#041510" />
      <View style={styles.header}><View style={styles.brandMark}><Text style={styles.brandMarkText}>N</Text></View><Text style={styles.brand}>NOVA</Text><View style={styles.preview}><Text style={styles.previewText}>PREVIEW</Text></View></View>
      <ScrollView contentContainerStyle={styles.content}>
        {tab === "Home" ? renderHome() : tab === "Wallet" ? <WalletOnboarding onClose={() => setTab("Home")} onWalletReady={setWalletAddress} onBackupStatusChange={handleBackupStatusChange} backupRequestId={backupRequestId} /> : tab === "Send" ? renderSend() : tab === "TronSend" ? renderTronSend() : tab === "Receive" ? renderReceive() : tab === "Activity" ? renderActivity() : tab === "Assets" ? renderAssets() : tab === "Shield" ? <ShieldCenter walletAddress={walletAddress} incomingTokenAlerts={receivedTokenAlerts} /> : renderSettings()}
        <Text style={styles.notice}>{notice}</Text>
        <Text style={styles.footer}>NOVA WALLET · V1 DEVELOPMENT PREVIEW</Text>
      </ScrollView>
      {tab !== "Wallet" && <View style={styles.tabBar}>{(["Home", "Wallet", "Send", "Receive", "Activity", "Assets", "Shield", "Settings"] as Tab[]).map((item) => <TouchableOpacity key={item} activeOpacity={0.78} onPress={() => setTab(item)} style={[styles.tab, tab === item && styles.tabActiveItem]}><Text style={[styles.tabLabel, tab === item && styles.tabActive]}>{item === "Home" ? "⌂" : item === "Wallet" ? "◉" : item === "Send" ? "↗" : item === "Receive" ? "↓" : item === "Activity" ? "▤" : item === "Assets" ? "◈" : item === "Shield" ? "⬡" : "⚙"}</Text><Text style={[styles.tabName, tab === item && styles.tabActive]}>{item === "Home" ? "首页" : item === "Wallet" ? "钱包" : item === "Send" ? "发送" : item === "Receive" ? "接收" : item === "Activity" ? "记录" : item === "Assets" ? "资产" : item === "Shield" ? "Shield" : "我的"}</Text></TouchableOpacity>)}</View>}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#03140E" },
  header: { height: 62, flexDirection: "row", alignItems: "center", paddingHorizontal: 20, backgroundColor: "#061B13", borderBottomWidth: 1, borderBottomColor: "#194735" },
  brandMark: { width: 34, height: 34, borderRadius: 12, backgroundColor: "#0D7654", borderWidth: 1, borderColor: "#38C99A", alignItems: "center", justifyContent: "center", shadowColor: "#16B981", shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.24, shadowRadius: 7, elevation: 3 },
  brandMarkText: { color: "#E7FFF7", fontSize: 18, fontWeight: "900" },
  brand: { color: "#E9FFF8", fontSize: 19, fontWeight: "800", letterSpacing: 2, marginLeft: 9 },
  preview: { marginLeft: "auto", borderWidth: 1, borderColor: "#17684F", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5 },
  previewText: { color: "#69DDB8", fontSize: 9, letterSpacing: 1.2, fontWeight: "700" },
  content: { padding: 18, paddingBottom: 28, gap: 17 },
  portfolioHero: { minHeight: 205, padding: 20, borderRadius: 24, borderWidth: 1, borderColor: "#2A9D70", backgroundColor: "#073421", overflow: "hidden", shadowColor: "#16C78D", shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.18, shadowRadius: 14, elevation: 4 },
  portfolioTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  portfolioLive: { flexDirection: "row", alignItems: "center", gap: 5, borderWidth: 1, borderColor: "#287653", borderRadius: 20, paddingHorizontal: 8, paddingVertical: 5 },
  portfolioLiveText: { color: "#9FEBC7", fontSize: 8, letterSpacing: 1, fontWeight: "800" },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#52E7AE" },
  portfolioLabel: { color: "#A8CDB9", fontSize: 11, marginTop: 18 },
  portfolioBalance: { color: "#F0FFF7", fontSize: 34, fontWeight: "900", letterSpacing: -1, marginTop: 6 },
  portfolioSub: { color: "#84B39A", fontSize: 10, marginTop: 6, maxWidth: "80%" },
  portfolioWave: { position: "absolute", right: -24, bottom: 26, width: 158, height: 70, opacity: 0.55, transform: [{ rotate: "-12deg" }] },
  waveLine: { position: "absolute", width: 170, height: 48, borderTopWidth: 2, borderColor: "#55F2B8", borderRadius: 80, top: 20, right: 0 },
  waveLineSecond: { top: 32, right: 10, borderColor: "#16A7B9", opacity: 0.8 },
  portfolioGlow: { position: "absolute", width: 140, height: 140, borderRadius: 70, right: -48, top: 8, backgroundColor: "#14B77C", opacity: 0.12 },
  quickGrid: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  quickCircle: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 82, gap: 7, borderWidth: 1, borderColor: "#1B6347", borderRadius: 17, backgroundColor: "#08291D", paddingVertical: 10 },
  quickCircleDisabled: { opacity: 0.5 },
  quickCircleIcon: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "#0D7654", borderWidth: 1, borderColor: "#37DCA6" },
  quickCircleGlyph: { color: "#E7FFF7", fontSize: 18, fontWeight: "800" },
  quickCircleLabel: { color: "#B8D9C8", fontSize: 10, fontWeight: "700" },

  networkPicker: { flexDirection: "row", gap: 9 },
  networkChoice: { flex: 1, paddingVertical: 13, paddingHorizontal: 12, borderRadius: 15, borderWidth: 1, borderColor: "#28533E", backgroundColor: "#071D14", gap: 5 },
  networkChoiceActive: { borderColor: "#42C991", backgroundColor: "#0E3827", shadowColor: "#14A875", shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.16, shadowRadius: 6, elevation: 2 },
  networkChoiceTitle: { color: "#B8D7C7", fontWeight: "800", fontSize: 14 },
  networkChoiceTitleActive: { color: "#7CF0BF" },
  networkChoiceMeta: { color: "#7F9F8F", fontSize: 10 },
  mainnetWarning: { padding: 13, borderWidth: 1, borderColor: "#8B573A", borderRadius: 14, backgroundColor: "#2B1D15", gap: 5 },
  mainnetWarningTitle: { color: "#F2C08C", fontWeight: "800", fontSize: 13 },
  mainnetWarningText: { color: "#DDB99D", lineHeight: 18, fontSize: 11 },
  balancePanel: { backgroundColor: "#071D14", borderWidth: 1, borderColor: "#24533B", borderRadius: 18, padding: 16, gap: 8 },
  addressLabel: { color: "#81A895", fontSize: 10, fontWeight: "800", letterSpacing: 1.3, marginTop: 6 },
  accountAddress: { color: "#8BE4B9", fontSize: 13, lineHeight: 21, backgroundColor: "#061A12", borderColor: "#224A36", borderWidth: 1, borderRadius: 13, padding: 13 },
  hint: { color: "#7FA594", fontSize: 11, lineHeight: 18 },
  backupReminder: { padding: 15, borderRadius: 16, backgroundColor: "#2A2414", borderWidth: 1, borderColor: "#8A7130", gap: 9 },
  backupReminderTitle: { color: "#F1D98A", fontSize: 13, fontWeight: "800" },
  receivedAlert: { padding: 15, borderRadius: 16, backgroundColor: "#102B20", borderWidth: 1, borderColor: "#267454", gap: 9 },
  receivedAlertHigh: { backgroundColor: "#2B1D16", borderColor: "#B95D3C" },
  receivedAlertTitle: { color: "#F0D58A", fontSize: 12, fontWeight: "800" },
  hero: { minHeight: 192, padding: 23, borderRadius: 26, backgroundColor: "#08291D", borderWidth: 1, borderColor: "#1B6347", overflow: "hidden", justifyContent: "center", shadowColor: "#000000", shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.24, shadowRadius: 14, elevation: 5 },
  eyebrow: { color: "#61D8B2", fontSize: 10, letterSpacing: 2, fontWeight: "700" },
  heroTitle: { color: "#F1FFF9", fontSize: 37, fontWeight: "800", lineHeight: 43, marginTop: 12 },
  green: { color: "#25DDA8" },
  muted: { color: "#9BB8AC", fontSize: 13, lineHeight: 20, marginTop: 8 },
  mutedSmall: { color: "#78998B", fontSize: 11, marginTop: 4 },
  heroGlow: { position: "absolute", width: 150, height: 150, borderRadius: 100, backgroundColor: "#0B7255", opacity: 0.18, right: -40, top: 20 },
  card: { backgroundColor: "#0A2118", borderRadius: 22, borderWidth: 1, borderColor: "#1B4935", padding: 19, gap: 13, shadowColor: "#000000", shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.2, shadowRadius: 10, elevation: 3 },
  cardLabel: { color: "#80A99A", fontSize: 10, letterSpacing: 1.5, fontWeight: "700" },
  balance: { color: "#F0FFF8", fontSize: 31, fontWeight: "800" },
  row: { flexDirection: "row", gap: 10, marginTop: 8 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  action: { borderWidth: 1, borderColor: "#28694D", borderRadius: 16, paddingVertical: 13, paddingHorizontal: 16, alignItems: "center", flex: 1, backgroundColor: "#0B291E", minHeight: 50 },
  primaryAction: { backgroundColor: "#13A979", borderColor: "#36D9A4" },
  actionText: { color: "#B8E9D7", fontWeight: "700", fontSize: 13 },
  primaryActionText: { color: "#032017" },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 },
  sectionTitle: { color: "#E8FFF6", fontSize: 18, fontWeight: "800" },
  chain: { flexDirection: "row", alignItems: "center", padding: 13, backgroundColor: "#091F18", borderRadius: 15, borderWidth: 1, borderColor: "#14372A" },
  coin: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  coinText: { color: "#FFFFFF", fontSize: 16, fontWeight: "800" },
  chainInfo: { flex: 1, marginLeft: 12 },
  chainName: { color: "#E6FFF5", fontSize: 14, fontWeight: "700" },
  chevron: { color: "#5B9A81", fontSize: 24 },
  liveTag: { color: "#54DBB1", fontSize: 9, letterSpacing: 1, borderWidth: 1, borderColor: "#1C7254", borderRadius: 12, paddingHorizontal: 8, paddingVertical: 4 },
  shieldIcon: { width: 62, height: 62, borderRadius: 20, backgroundColor: "#063F2E", borderWidth: 1, borderColor: "#1BAA7C", alignItems: "center", justifyContent: "center", alignSelf: "center" },
  shieldCheck: { color: "#35E3B0", fontSize: 34, fontWeight: "800" },
  securityRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderTopWidth: 1, borderTopColor: "#173B2D", paddingVertical: 13 },
  securityTitle: { color: "#D8F4E9", fontSize: 13, fontWeight: "600" },
  status: { color: "#A6BBAF", fontSize: 11 },
  warning: { backgroundColor: "#292512", borderRadius: 12, padding: 13, borderWidth: 1, borderColor: "#645329" },
  warningTitle: { color: "#E9C66A", fontWeight: "800", fontSize: 12 },
  footnote: { color: "#80A99A", fontSize: 12, lineHeight: 18, marginTop: 16 },
  notice: { color: "#80A99A", textAlign: "center", fontSize: 11, lineHeight: 17 },
  footer: { color: "#547B6A", textAlign: "center", fontSize: 9, letterSpacing: 1.2, marginTop: 4 },
  tabBar: { height: 72, flexDirection: "row", backgroundColor: "#04170F", borderTopWidth: 1, borderTopColor: "#194735", justifyContent: "space-around", alignItems: "center", paddingHorizontal: 6 },
  tab: { alignItems: "center", justifyContent: "center", flex: 1, gap: 3, minHeight: 56, marginHorizontal: 3, borderRadius: 15 },
  tabLabel: { color: "#719487", fontSize: 21 },
  tabName: { color: "#719487", fontSize: 10 },
  tabActive: { color: "#50E2B0", fontWeight: "800" },
  tabActiveItem: { backgroundColor: "#0D3022", borderWidth: 1, borderColor: "#1E6044" },
});
