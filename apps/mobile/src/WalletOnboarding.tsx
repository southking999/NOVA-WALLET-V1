import React, { useEffect, useMemo, useState } from "react";
import NovaButton from "./NovaButton";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import {
  createEvmWallet,
  importEvmWallet,
  unlockEvmWallet,
  type CreatedEvmWallet,
  type EncryptedSecret
} from "@nova/wallet-core";
import {
  loadEncryptedSecret,
  loadRecoveryPhraseBackupConfirmed,
  saveEncryptedSecret,
  saveRecoveryPhraseBackupConfirmed
} from "./secure-vault-storage";

type Mode = "choose" | "create" | "import" | "unlock" | "backupPassword" | "backupPrep" | "backup" | "complete";

type Props = {
  onClose: () => void;
  onWalletReady?: (address: string) => void;
  onBackupStatusChange?: (confirmed: boolean | null) => void;
  backupRequestId?: number;
};

export default function WalletOnboarding({
  onClose,
  onWalletReady,
  onBackupStatusChange,
  backupRequestId = 0
}: Props) {
  const [mode, setMode] = useState<Mode>("choose");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [phraseInput, setPhraseInput] = useState("");
  const [verification, setVerification] = useState("");
  const [wallet, setWallet] = useState<CreatedEvmWallet | null>(null);
  const [storedVault, setStoredVault] = useState<EncryptedSecret | null>(null);
  const [address, setAddress] = useState("");
  const [storageReady, setStorageReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [prepAcknowledged, setPrepAcknowledged] = useState(false);
  const [phraseAcknowledged, setPhraseAcknowledged] = useState(false);
  const [backupConfirmed, setBackupConfirmed] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const vault = await loadEncryptedSecret();
        if (!active) return;
        setStoredVault(vault);
        if (vault) {
          const confirmed = await loadRecoveryPhraseBackupConfirmed();
          if (!active) return;
          setBackupConfirmed(confirmed);
          onBackupStatusChange?.(confirmed);
        } else {
          setBackupConfirmed(false);
          onBackupStatusChange?.(null);
        }
      } catch (cause) {
        if (active) {
          const code = cause instanceof Error ? cause.message : "UNKNOWN_ERROR";
          setError("读取本地钱包失败：" + code);
          onBackupStatusChange?.(null);
        }
      } finally {
        if (active) setStorageReady(true);
      }
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (backupRequestId > 0 && storedVault && storageReady) {
      setError("");
      setPassword("");
      setPrepAcknowledged(false);
      setPhraseAcknowledged(false);
      setMode("backupPrep");
    }
  }, [backupRequestId, storedVault, storageReady]);

  const words = useMemo(() => wallet?.recoveryPhrase.split(" ") ?? [], [wallet]);

  async function startWallet() {
    setError("");
    if (password.length < 10) return setError("请设置至少 10 位的钱包密码。");
    if (password !== confirmPassword) return setError("两次输入的密码不一致。");
    setBusy(true);
    try {
      const created = mode === "create"
        ? await createEvmWallet(password)
        : await importEvmWallet(phraseInput, password);

      if (mode === "import") {
        // Conservatively require an explicit backup confirmation for imported wallets too.
        // If the app closes during import, a missing status still defaults to not confirmed.
        await saveRecoveryPhraseBackupConfirmed(false);
        await saveEncryptedSecret(created.encryptedSecret);
        setStoredVault(created.encryptedSecret);
        setBackupConfirmed(false);
        onBackupStatusChange?.(false);
        setAddress(created.address);
        onWalletReady?.(created.address);
        setWallet(null);
        setPassword("");
        setConfirmPassword("");
        setPhraseInput("");
        setVerification("");
        setMode("complete");
      } else {
        setAddress(created.address);
        setPassword("");
        setConfirmPassword("");
        setPhraseInput("");
        setVerification("");
        setPrepAcknowledged(false);
        setPhraseAcknowledged(false);
        setWallet(created);
        // No vault is committed until phrase backup verification succeeds.
        setMode("backupPrep");
      }
    } catch (cause) {
      const code = cause instanceof Error ? cause.message : "UNKNOWN_ERROR";
      if (code === "INVALID_RECOVERY_PHRASE") {
        setError("助记词无效，请检查单词和顺序。");
      } else if (code === "WEB_CRYPTO_UNAVAILABLE") {
        setError("设备加密模块没有启动，请重新安装 NOVA 开发版。");
      } else {
        setError("钱包初始化或安全保存失败：" + code);
      }
    } finally {
      setBusy(false);
    }
  }

  async function unlockWallet() {
    if (!storedVault) {
      setError("本机没有找到已保存的钱包，请使用助记词导入。");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const unlocked = await unlockEvmWallet(storedVault, password);
      setAddress(unlocked.address);
      onWalletReady?.(unlocked.address);
      setPassword("");
      setMode("complete");
    } catch {
      setError("钱包密码不正确，或本地加密数据无法验证。");
    } finally {
      setBusy(false);
    }
  }

  function continueToPhrase() {
    setError("");
    if (!prepAcknowledged) {
      setError("请先确认已开启飞行模式，再继续备份。");
      return;
    }
    setMode(wallet ? "backup" : "backupPassword");
  }

  async function unlockForBackup() {
    if (!storedVault) {
      setError("本机没有找到已保存的钱包，请先导入或恢复钱包。");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const unlocked = await unlockEvmWallet(storedVault, password);
      setAddress(unlocked.address);
      // Keep the phrase local and reveal it only after the airplane-mode confirmation.
      setWallet({
        recoveryPhrase: unlocked.recoveryPhrase,
        address: unlocked.address,
        encryptedSecret: storedVault
      });
      setPassword("");
      setMode("backup");
    } catch {
      setError("钱包密码不正确，或本地加密数据无法验证。");
    } finally {
      setBusy(false);
    }
  }

  async function finishBackup() {
    if (!wallet || verification.trim().split(/\s+/).join(" ") !== wallet.recoveryPhrase) {
      setError("助记词核对不一致，请按原顺序重新输入。");
      return;
    }
    setError("");
    setBusy(true);
    try {
      await saveEncryptedSecret(wallet.encryptedSecret);
      await saveRecoveryPhraseBackupConfirmed(true);
      setStoredVault(wallet.encryptedSecret);
      setBackupConfirmed(true);
      onBackupStatusChange?.(true);
      onWalletReady?.(wallet.address);
      // Drop the plaintext recovery phrase from component state after successful verification.
      setWallet(null);
      setVerification("");
      setPrepAcknowledged(false);
      setPhraseAcknowledged(false);
      setMode("complete");
    } catch (cause) {
      const code = cause instanceof Error ? cause.message : "UNKNOWN_ERROR";
      setError("钱包安全保存或备份状态写入失败，请保持本页并重试：" + code);
    } finally {
      setBusy(false);
    }
  }

  const field = (value: string, onChangeText: (value: string) => void, placeholder: string, secureTextEntry = false, multiline = false) => (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor="#78998B"
      secureTextEntry={secureTextEntry}
      multiline={multiline}
      autoCapitalize="none"
      autoCorrect={false}
      spellCheck={false}
      textAlignVertical={multiline ? "top" : "center"}
      style={[styles.input, multiline && styles.multiline]}
    />
  );

  const action = (label: string, onPress: () => void, disabled = false) => (
    <NovaButton label={label} onPress={onPress} disabled={disabled} variant="primary" />
  );

  return <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
    <Text style={styles.kicker}>NOVA WALLET · ANDROID</Text>
    <Text style={styles.title}>
      {mode === "choose" ? "设置你的钱包"
        : mode === "backupPrep" ? "备份前的安全准备"
        : mode === "backup" ? "备份恢复助记词"
        : mode === "backupPassword" ? "验证钱包密码"
        : mode === "complete" ? "钱包已准备好"
        : mode === "unlock" ? "解锁钱包"
        : mode === "import" ? "导入现有钱包" : "创建新钱包"}
    </Text>
    <Text style={styles.copy}>私钥和助记词只应由你本人保管。请勿截图、分享或发送给任何人。</Text>

    {!storageReady && mode === "choose" && <ActivityIndicator color="#35DDAA" />}
    {storageReady && mode === "choose" && <>
      {storedVault ? <>
        <Text style={styles.copy}>这台设备上已有一个加密保存的钱包。</Text>
        {action("解锁现有钱包", () => { setMode("unlock"); setError(""); })}
        {action("使用助记词恢复（替换本机钱包）", () => { setMode("import"); setError(""); })}
      </> : <>
        {action("创建新钱包", () => { setMode("create"); setError(""); })}
        {action("导入已有钱包", () => { setMode("import"); setError(""); })}
      </>}
    </>}

    {(mode === "create" || mode === "import") && <>
      {mode === "import" && field(phraseInput, setPhraseInput, "输入 12 或 24 个助记词，按空格分隔", false, true)}
      {field(password, setPassword, "设置钱包密码（至少 10 位）", true)}
      {field(confirmPassword, setConfirmPassword, "再次输入钱包密码", true)}
      {action(mode === "create" ? "生成新钱包" : "导入钱包并加密保存", startWallet, busy)}
      {busy && <ActivityIndicator color="#35DDAA" />}
    </>}

    {mode === "unlock" && <>
      {field(password, setPassword, "输入钱包密码", true)}
      {action("解锁", unlockWallet, busy)}
      {busy && <ActivityIndicator color="#35DDAA" />}
    </>}

    {mode === "backupPrep" && <>
      <View style={styles.warning}>
        <Text style={styles.warningTitle}>请先开启手机飞行模式</Text>
        <Text style={styles.warningText}>在显示助记词之前，请下拉 Android 快捷设置并开启“飞行模式”，同时确认 Wi-Fi 和个人热点已关闭。请在没有他人旁观的安全环境中操作。</Text>
      </View>
      <View style={styles.privacy}>
        <Text style={styles.privacyTitle}>NOVA 不保管你的明文助记词或私钥</Text>
        <Text style={styles.privacyText}>助记词在你的设备本地生成或解密；NOVA 不会接收或上传明文助记词、私钥或钱包密码。钱包数据只以密码加密形式保存在本机安全存储中。</Text>
      </View>
      <View style={styles.caution}>
        <Text style={styles.cautionText}>说明：飞行模式是额外的离线防护措施，不是安全证明。本应用无法自动验证系统飞行模式状态，也无法防止已被恶意软件控制或录屏的设备。若怀疑设备不安全，请不要在此设备上显示助记词。</Text>
      </View>
      <TouchableOpacity onPress={() => setPrepAcknowledged(!prepAcknowledged)} style={styles.ack}>
        <Text style={styles.ackText}>{prepAcknowledged ? "☑" : "□"}  我已开启飞行模式，并确认 Wi-Fi / 热点已关闭</Text>
      </TouchableOpacity>
      {action("确认后显示助记词", continueToPhrase, !prepAcknowledged)}
    </>}

    {mode === "backupPassword" && <>
      <View style={styles.warning}>
        <Text style={styles.warningText}>飞行模式准备步骤已确认。请输入本机钱包密码，NOVA 将在本机解密助记词供你离线备份；不会将助记词发送到服务器。</Text>
      </View>
      {field(password, setPassword, "输入钱包密码", true)}
      {action("在本机解锁并显示助记词", unlockForBackup, busy)}
      {busy && <ActivityIndicator color="#35DDAA" />}
    </>}

    {mode === "backup" && wallet && <>
      <View style={styles.warning}>
        <Text style={styles.warningTitle}>请离线抄写，并按顺序保管</Text>
        <Text style={styles.warningText}>任何人获得助记词都可能控制你的资产。请用纸笔抄写，勿截图、复制到聊天软件、云笔记或邮箱。NOVA 不会接收或上传这组明文助记词。</Text>
      </View>
      <View style={styles.wordGrid}>{words.map((word, index) => <View key={index} style={styles.word}><Text style={styles.wordNumber}>{index + 1}</Text><Text style={styles.wordText}>{word}</Text></View>)}</View>
      <TouchableOpacity onPress={() => setPhraseAcknowledged(!phraseAcknowledged)} style={styles.ack}>
        <Text style={styles.ackText}>{phraseAcknowledged ? "☑" : "□"}  我已离线抄写，并确认不会分享助记词</Text>
      </TouchableOpacity>
      {phraseAcknowledged && <>
        {field(verification, setVerification, "重新输入全部助记词以完成核对", false, true)}
        {action("核对并确认备份完成", finishBackup, busy)}
      </>}
    </>}

    {mode === "complete" && <>
      <View style={styles.address}><Text style={styles.addressLabel}>你的 EVM 收款地址</Text><Text selectable style={styles.addressText}>{address}</Text></View>
      {backupConfirmed ? (
        <View style={styles.success}><Text style={styles.successTitle}>助记词备份已确认</Text><Text style={styles.successText}>请继续将纸质备份保存在安全、独立的位置。NOVA 不会替你保管明文助记词。</Text></View>
      ) : (
        <View style={styles.warning}>
          <Text style={styles.warningTitle}>安全提醒：助记词尚未确认备份</Text>
          <Text style={styles.warningText}>若设备损坏、丢失或应用数据被清除，你可能无法恢复钱包。建议立即完成离线备份。</Text>
          {action("现在进行安全备份", () => { setError(""); setPrepAcknowledged(false); setMode("backupPrep"); })}
        </View>
      )}
      <Text style={styles.copy}>钱包数据已加密保存在这台设备的安全存储中。更换设备或卸载应用前，请先确认你持有可用的离线助记词备份。</Text>
      {action("返回", onClose)}
    </>}

    {!!error && <Text style={styles.error}>{error}</Text>}
    {mode !== "choose" && mode !== "complete" && <TouchableOpacity onPress={() => {
      setMode("choose");
      setPassword("");
      setConfirmPassword("");
      setPhraseInput("");
      setWallet(null);
      setVerification("");
      setPrepAcknowledged(false);
      setPhraseAcknowledged(false);
      setError("");
    }}><Text style={styles.back}>返回上一步</Text></TouchableOpacity>}
  </ScrollView>;
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, backgroundColor: "#03140E", padding: 22, gap: 16 },
  kicker: { color: "#54DBB1", fontSize: 10, letterSpacing: 2, fontWeight: "800", marginTop: 12 },
  title: { color: "#E9FFF8", fontSize: 27, fontWeight: "800", marginTop: 8 },
  copy: { color: "#9BB8AC", fontSize: 13, lineHeight: 21 },
  input: { minHeight: 52, borderWidth: 1, borderColor: "#286047", borderRadius: 14, color: "#E9FFF8", paddingHorizontal: 15, backgroundColor: "#071D14", fontSize: 14 },
  multiline: { minHeight: 116, paddingTop: 15, textAlignVertical: "top" },
  button: { minHeight: 50, borderRadius: 13, backgroundColor: "#0B9A70", justifyContent: "center", alignItems: "center", padding: 12, marginTop: 4 },
  disabled: { opacity: 0.55 },
  buttonText: { color: "#032017", fontWeight: "800", fontSize: 14 },
  warning: { borderWidth: 1, borderColor: "#7D6A32", backgroundColor: "#252315", borderRadius: 16, padding: 15, gap: 6 },
  warningTitle: { color: "#F1D98A", fontWeight: "800", fontSize: 13 },
  warningText: { color: "#F1D98A", lineHeight: 20, fontSize: 12 },
  privacy: { borderWidth: 1, borderColor: "#28694D", backgroundColor: "#0A2419", borderRadius: 16, padding: 15, gap: 6 },
  privacyTitle: { color: "#8AF0C8", fontWeight: "800", fontSize: 13 },
  privacyText: { color: "#B8E9D7", fontSize: 12, lineHeight: 20 },
  caution: { borderWidth: 1, borderColor: "#6E4D2E", backgroundColor: "#261A12", borderRadius: 12, padding: 12 },
  cautionText: { color: "#E5B78A", fontSize: 11, lineHeight: 18 },
  wordGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  word: { width: "31%", minHeight: 46, flexDirection: "row", alignItems: "center", backgroundColor: "#0B271B", borderRadius: 12, paddingHorizontal: 9, borderWidth: 1, borderColor: "#24543B" },
  wordNumber: { color: "#5B9A81", fontSize: 10, width: 18 },
  wordText: { color: "#E9FFF8", fontSize: 12, fontWeight: "700" },
  ack: { paddingVertical: 8 },
  ackText: { color: "#B8E9D7", fontSize: 12, lineHeight: 18 },
  address: { backgroundColor: "#0A2419", borderWidth: 1, borderColor: "#28694D", borderRadius: 16, padding: 16, gap: 9 },
  addressLabel: { color: "#80A99A", fontSize: 11 },
  addressText: { color: "#E9FFF8", fontSize: 13 },
  success: { borderWidth: 1, borderColor: "#27865C", backgroundColor: "#0A2B1D", borderRadius: 16, padding: 15, gap: 6 },
  successTitle: { color: "#8AF0C8", fontWeight: "800", fontSize: 13 },
  successText: { color: "#B8E9D7", fontSize: 12, lineHeight: 19 },
  error: { color: "#FF9B9B", fontSize: 12, lineHeight: 18 },
  back: { color: "#75CDAE", textAlign: "center", padding: 12 }
});
