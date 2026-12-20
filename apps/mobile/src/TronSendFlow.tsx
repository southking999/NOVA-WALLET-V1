import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from "react-native";
import {
  broadcastSignedTronTransfer,
  createShieldAdvisory,
  deriveEncryptedTronAddress,
  fetchTronTransactionConfirmation,
  formatSunAsTrx,
  inspectTronNativeTransfer,
  normalizeTronAddress,
  parseTrxAmountToSun,
  prepareTronTransfer,
  signEncryptedTronTransfer,
  type PreparedTronTransfer,
  type TronNativeTransferInspection
} from "@nova/wallet-core";
import { loadEncryptedSecret } from "./secure-vault-storage";
import {
  deleteTronGridApiKey,
  loadTronGridApiKey,
  saveTronGridApiKey
} from "./tron-api-key-storage";
import {
  loadTronLocalActivity,
  saveTronLocalActivity,
  updateTronLocalActivity,
  type TronLocalActivity
} from "./tron-transaction-history";

type Props = { onClose: () => void };
type FlowState = "edit" | "review" | "broadcast-result";

function friendlyError(cause: unknown): string {
  const code = cause instanceof Error ? cause.message : "UNKNOWN_ERROR";
  const messages: Record<string, string> = {
    "PASSWORD_REQUIRED": "请输入钱包密码。",
    "INVALID_PASSWORD": "钱包密码不正确。",
    "TRON_API_KEY_INVALID": "TronGrid API Key 格式无效。",
    "TRON_PRODUCTION_API_KEY_REQUIRED": "请先保存设备本机的 TronGrid API Key。",
    "TRON_MAINNET_ENDPOINT_NOT_ALLOWED": "当前 RPC 地址不是允许的 TRON 主网官方节点。",
    "TRON_RPC_TIMEOUT": "TRON 主网节点请求超时；尚未发起广播。",
    "TRON_RPC_UNAVAILABLE": "TRON 主网节点暂时无法访问；尚未进入签名或广播步骤。",
    "TRON_ACCOUNT_NOT_ACTIVATED": "当前发送账户尚未在 TRON 主网激活。",
    "TRON_SENDER_ACCOUNT_NOT_ACTIVATED": "发送账户尚未激活，无法发起转账。",
    "TRON_INSUFFICIENT_BALANCE": "TRX 余额不足，无法覆盖转账金额。",
    "TRON_INSUFFICIENT_BALANCE_FOR_AMOUNT_AND_FEE": "TRX 余额不足以同时覆盖转账金额与当前估算网络费用。",
    "TRON_BANDWIDTH_FEE_UNKNOWN": "节点没有提供当前 Bandwidth 费率，NOVA 拒绝猜测费用。",
    "TRON_ACCOUNT_ACTIVATION_FEE_UNKNOWN": "节点没有提供新账户创建费用，NOVA 拒绝猜测费用。",
    "TRON_ACCOUNT_ACTIVATION_BANDWIDTH_RATE_UNKNOWN": "节点没有提供账户激活 Bandwidth 倍率，NOVA 拒绝猜测费用。",
    "TRON_ACCOUNT_ACTIVATION_BANDWIDTH_FEE_UNKNOWN": "节点没有提供账户激活时的 Bandwidth 不足费用。",
    "TRON_TRANSACTION_EXPIRED_OR_INVALID_WINDOW": "交易准备信息已过期，请重新生成交易预览。",
    "TRON_RECIPIENT_MISMATCH": "交易收款地址与签名前预览不一致。",
    "TRON_AMOUNT_MISMATCH": "交易金额与签名前预览不一致。",
    "TRON_SENDER_MISMATCH": "交易发送地址与本地钱包不一致。",
    "INVALID_TRX_AMOUNT_FORMAT": "TRX 数量最多允许 6 位小数，且不能包含负数或科学计数法。",
    "TRX_AMOUNT_MUST_BE_POSITIVE": "TRX 数量必须大于零。",
    "INVALID_TRON_ADDRESS": "TRON 收款地址格式或校验和无效。",
    "INVALID_TRON_HEX_ADDRESS": "TRON 十六进制收款地址无效。"
  };
  return messages[code] ?? ("操作未完成：" + code);
}

function buttonStyle(primary = false) {
  return {
    minHeight: 46,
    paddingHorizontal: 14,
    borderRadius: 11,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: primary ? "#0B9A70" : "#09271B",
    borderWidth: primary ? 0 : 1,
    borderColor: "#3C8B63"
  };
}

function statusLabel(status: TronLocalActivity["status"]): string {
  switch (status) {
    case "signed-not-broadcast": return "本机已签名 · 广播状态未知";
    case "broadcast-accepted": return "节点已接受广播 · 等待固化";
    case "uncertain": return "广播结果不确定 · 请先查哈希";
    case "solidified-success": return "已固化 · 执行成功";
    case "solidified-failed": return "已固化 · 执行失败";
    case "solidified-unknown": return "已固化 · 执行结果未知";
  }
}

export default function TronSendFlow({ onClose }: Props) {
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [apiKeySaved, setApiKeySaved] = useState(false);
  const [apiKeyNotice, setApiKeyNotice] = useState("");
  const [recipientInput, setRecipientInput] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [preparePassword, setPreparePassword] = useState("");
  const [signPassword, setSignPassword] = useState("");
  const [prepared, setPrepared] = useState<PreparedTronTransfer | null>(null);
  const [shieldReview, setShieldReview] = useState<TronNativeTransferInspection | null>(null);
  const [reviewAccepted, setReviewAccepted] = useState(false);
  const [flowState, setFlowState] = useState<FlowState>("edit");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [transactionId, setTransactionId] = useState("");
  const [activities, setActivities] = useState<TronLocalActivity[]>([]);

  useEffect(() => {
    let active = true;
    void Promise.all([loadTronGridApiKey(), loadTronLocalActivity()])
      .then(([key, history]) => {
        if (!active) return;
        setApiKeySaved(Boolean(key));
        setActivities(history);
      })
      .catch(() => {
        if (!active) return;
        setError("无法读取本机 TRON 设置或历史；NOVA 不会将未知状态显示为成功。");
      });
    return () => { active = false; };
  }, []);

  async function persistApiKey() {
    setError("");
    setApiKeyNotice("");
    try {
      await saveTronGridApiKey(apiKeyInput);
      setApiKeyInput("");
      setApiKeySaved(true);
      setApiKeyNotice("TronGrid API Key 已加密保存在此设备的系统安全存储中。");
    } catch (cause) {
      setError(friendlyError(cause));
    }
  }

  async function removeApiKey() {
    setError("");
    try {
      await deleteTronGridApiKey();
      setApiKeySaved(false);
      setApiKeyInput("");
      setApiKeyNotice("本机已删除 TronGrid API Key。");
    } catch {
      setError("无法删除本机 API Key。");
    }
  }

  async function refreshActivities() {
    try {
      setActivities(await loadTronLocalActivity());
    } catch {
      setError("本机 TRON 记录无法读取；原交易哈希可能仍可从区块浏览器查询。");
    }
  }

  async function prepareReview() {
    setBusy(true);
    setError("");
    setNotice("");
    setPrepared(null);
    setShieldReview(null);
    setReviewAccepted(false);
    try {
      const apiKey = await loadTronGridApiKey();
      if (!apiKey) throw new Error("TRON_PRODUCTION_API_KEY_REQUIRED");
      const encryptedSecret = await loadEncryptedSecret();
      if (!encryptedSecret) throw new Error("WALLET_NOT_FOUND");
      const password = preparePassword;
      setPreparePassword("");
      if (!password) throw new Error("PASSWORD_REQUIRED");
      const from = await deriveEncryptedTronAddress({
        encryptedSecret,
        password,
        addressIndex: 0
      });
      const to = normalizeTronAddress(recipientInput);
      const amountSun = parseTrxAmountToSun(amountInput);
      const result = await prepareTronTransfer({
        from,
        to,
        amountSun,
        rpc: { apiKey }
      });
      const inspection = inspectTronNativeTransfer({
        from: result.review.from,
        to: result.review.to,
        amountSun: result.review.amountSun
      });
      setPrepared(result);
      setShieldReview(inspection);
      setFlowState("review");
      setPreparePassword("");
      setSignPassword("");
    } catch (cause) {
      setError(friendlyError(cause));
    } finally {
      setBusy(false);
    }
  }

  async function signAndBroadcast() {
    if (!prepared) return;
    if (!reviewAccepted) {
      setError("请先确认网络、发送地址、接收地址、金额和费用均与预期一致。");
      return;
    }
    if (!signPassword) {
      setError("请输入钱包密码以在本机签名。");
      return;
    }
    const signingPassword = signPassword;
    setSignPassword("");
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (Date.now() >= prepared.review.expiration - 10_000) {
        throw new Error("TRON_TRANSACTION_EXPIRED_OR_INVALID_WINDOW");
      }
      const apiKey = await loadTronGridApiKey();
      if (!apiKey) throw new Error("TRON_PRODUCTION_API_KEY_REQUIRED");
      const encryptedSecret = await loadEncryptedSecret();
      if (!encryptedSecret) throw new Error("WALLET_NOT_FOUND");
      const signed = await signEncryptedTronTransfer({
        encryptedSecret,
        password: signingPassword,
        transaction: prepared.transaction,
        expected: {
          from: prepared.review.from,
          to: prepared.review.to,
          amountSun: prepared.review.amountSun
        },
        addressIndex: 0
      });
      setSignPassword("");
      setTransactionId(signed.review.txID);
      const baseActivity: TronLocalActivity = {
        network: "tron-mainnet",
        transactionId: signed.review.txID,
        from: signed.review.from,
        to: signed.review.to,
        amountSun: signed.review.amountSun.toString(),
        createdAt: new Date().toISOString(),
        status: "signed-not-broadcast"
      };
      try {
        await saveTronLocalActivity(baseActivity);
        await refreshActivities();
      } catch {
        setNotice("本机交易记录保存失败；请保留交易哈希并在区块浏览器核对。");
      }
      setFlowState("broadcast-result");
      try {
        const broadcast = await broadcastSignedTronTransfer({
          transaction: signed.signedTransaction,
          expectedTransactionId: signed.review.txID,
          rpc: { apiKey }
        });
        setNotice(
          broadcast.message +
          " 节点接受广播不是交易成功；稍后请查询 SolidityNode 固化回执。"
        );
        try {
          await updateTronLocalActivity({
            transactionId: signed.review.txID,
            status: "broadcast-accepted"
          });
          await refreshActivities();
        } catch {
          setNotice(
            broadcast.message +
            " 但本机活动记录更新失败；请保留交易哈希并稍后手动查询。"
          );
        }
      } catch (broadcastError) {
        try {
          await updateTronLocalActivity({
            transactionId: signed.review.txID,
            status: "uncertain"
          });
          await refreshActivities();
        } catch {
          setNotice("本机历史无法更新。请先复制并保存当前交易哈希，不要盲目重复发送。");
        }
        setError(
          "广播请求未能得到明确结果。交易可能未发出，也可能已被节点接收；不要直接重新发送，请先查询此交易哈希。 " +
          friendlyError(broadcastError)
        );
      }
    } catch (cause) {
      setError(friendlyError(cause));
    } finally {
      setSignPassword("");
      setBusy(false);
    }
  }

  async function checkConfirmation(id: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const apiKey = await loadTronGridApiKey();
      if (!apiKey) throw new Error("TRON_PRODUCTION_API_KEY_REQUIRED");
      const result = await fetchTronTransactionConfirmation({
        transactionId: id,
        rpc: { apiKey }
      });
      if (!result.solidified) {
        await updateTronLocalActivity({ transactionId: id, status: "uncertain" });
        setNotice("尚未取得 SolidityNode 已固化交易正文；交易可能仍在传播或待打包，不要重复发送。");
      } else {
        const status = result.execution === "success"
          ? "solidified-success"
          : result.execution === "failed"
            ? "solidified-failed"
            : "solidified-unknown";
        await updateTronLocalActivity({
          transactionId: id,
          status,
          ...(result.feeSun !== null ? { feeSun: result.feeSun.toString() } : {}),
          ...(result.blockNumber !== null ? { blockNumber: result.blockNumber.toString() } : {})
        });
        setNotice(result.explanation);
      }
      await refreshActivities();
    } catch (cause) {
      setError(friendlyError(cause));
    } finally {
      setBusy(false);
    }
  }

  async function openExplorer(id: string) {
    try {
      await Linking.openURL("https://tronscan.org/#/transaction/" + id);
    } catch {
      setError("无法打开 TRON 区块浏览器。");
    }
  }

  const riskLevel = shieldReview ? createShieldAdvisory(shieldReview.riskLevel).level : "R1";

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ color: "#E9FFF8", fontSize: 23, fontWeight: "800" }}>TRON · TRX 转账</Text>
        <Text style={{ color: "#F1D98A", fontSize: 9, borderWidth: 1, borderColor: "#705B32", padding: 6, borderRadius: 20 }}>MAINNET</Text>
      </View>
      <Text style={{ color: "#9BB8AC", fontSize: 11, lineHeight: 18 }}>
        原生 TRX 主网发送流程。交易由 TRON FullNode 创建，在本机核对、签名，再广播；NOVA 后端不会收到助记词、私钥或钱包密码。
      </Text>

      <View style={{ padding: 13, borderRadius: 12, borderWidth: 1, borderColor: "#28533E", backgroundColor: "#082319", gap: 8 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={{ color: "#E9FFF8", fontSize: 12, fontWeight: "800" }}>TRON 主网节点凭证</Text>
          <Text style={{ color: apiKeySaved ? "#8AF0C8" : "#F1D98A", fontSize: 9 }}>{apiKeySaved ? "本机已保存" : "需要配置"}</Text>
        </View>
        <Text style={{ color: "#9BB8AC", fontSize: 10, lineHeight: 16 }}>
          TronGrid 主网写操作需要 API Key。请在设备上粘贴你自己创建的 Key；它只保存在本机 SecureStore，并仅通过 TRON-PRO-API-KEY 请求头发送给官方节点。不要把它发到聊天或提交到代码仓库。
        </Text>
        {!apiKeySaved ? (
          <>
            <TextInput
              value={apiKeyInput}
              onChangeText={setApiKeyInput}
              placeholder="TronGrid API Key"
              placeholderTextColor="#6D8F80"
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              style={{ color: "#E9FFF8", borderWidth: 1, borderColor: "#28533E", borderRadius: 9, padding: 12, fontSize: 12 }}
            />
            <TouchableOpacity onPress={() => void persistApiKey()} disabled={busy || !apiKeyInput.trim()} style={buttonStyle(true)}>
              <Text style={{ color: "#032017", fontWeight: "800" }}>保存到此设备</Text>
            </TouchableOpacity>
          </>
        ) : (
          <TouchableOpacity onPress={() => void removeApiKey()} disabled={busy} style={buttonStyle(false)}>
            <Text style={{ color: "#C8EBDD", fontWeight: "700" }}>删除本机 API Key</Text>
          </TouchableOpacity>
        )}
        {!!apiKeyNotice && <Text style={{ color: "#8AF0C8", fontSize: 10 }}>{apiKeyNotice}</Text>}
      </View>

      {flowState === "edit" ? (
        <View style={{ gap: 12, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: "#28533E", backgroundColor: "#082319" }}>
          <Text style={{ color: "#E9FFF8", fontSize: 14, fontWeight: "800" }}>准备主网交易</Text>
          <Text style={{ color: "#A8CDB9", fontSize: 10 }}>接收地址（TRON Base58，T 开头）</Text>
          <TextInput
            value={recipientInput}
            onChangeText={setRecipientInput}
            placeholder="T..."
            placeholderTextColor="#6D8F80"
            autoCapitalize="none"
            autoCorrect={false}
            style={{ color: "#E9FFF8", borderWidth: 1, borderColor: "#28533E", borderRadius: 9, padding: 12, fontSize: 12 }}
          />
          <Text style={{ color: "#A8CDB9", fontSize: 10 }}>转账数量（TRX）</Text>
          <TextInput
            value={amountInput}
            onChangeText={setAmountInput}
            placeholder="例如 12.5"
            placeholderTextColor="#6D8F80"
            keyboardType="decimal-pad"
            style={{ color: "#E9FFF8", borderWidth: 1, borderColor: "#28533E", borderRadius: 9, padding: 12, fontSize: 14 }}
          />
          <Text style={{ color: "#A8CDB9", fontSize: 10 }}>钱包密码（仅本机派生发送地址，不会发往 RPC）</Text>
          <TextInput
            value={preparePassword}
            onChangeText={setPreparePassword}
            placeholder="输入本地钱包密码"
            placeholderTextColor="#6D8F80"
            secureTextEntry
            autoCapitalize="none"
            style={{ color: "#E9FFF8", borderWidth: 1, borderColor: "#28533E", borderRadius: 9, padding: 12, fontSize: 12 }}
          />
          <Text style={{ color: "#8AAE9D", fontSize: 9, lineHeight: 15 }}>
            金额使用整数 SUN 精确换算（1 TRX = 1,000,000 SUN），不经过浮点数。准备阶段只查询账户和创建未签名交易，不会广播或扣款。
          </Text>
          <TouchableOpacity onPress={() => void prepareReview()} disabled={busy || !apiKeySaved} style={[buttonStyle(true), { opacity: busy || !apiKeySaved ? 0.5 : 1 }]}>
            {busy ? <ActivityIndicator color="#E9FFF8" /> : <Text style={{ color: "#032017", fontWeight: "800" }}>读取主网并生成交易预览</Text>}
          </TouchableOpacity>
        </View>
      ) : null}

      {flowState === "review" && prepared ? (
        <View style={{ gap: 11, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: "#806B3B", backgroundColor: "#17170F" }}>
          <Text style={{ color: "#F1D98A", fontSize: 14, fontWeight: "800" }}>签名前逐项核对</Text>
          <View style={{ gap: 5 }}>
            <Text style={{ color: "#A8CDB9", fontSize: 9 }}>NETWORK</Text>
            <Text style={{ color: "#E9FFF8", fontSize: 12, fontWeight: "700" }}>TRON Mainnet · TRX</Text>
            <Text style={{ color: "#A8CDB9", fontSize: 9, marginTop: 6 }}>FROM</Text>
            <Text selectable style={{ color: "#E9FFF8", fontSize: 10 }}>{prepared.review.from}</Text>
            <Text style={{ color: "#A8CDB9", fontSize: 9, marginTop: 6 }}>TO</Text>
            <Text selectable style={{ color: "#E9FFF8", fontSize: 10 }}>{prepared.review.to}</Text>
            <Text style={{ color: "#A8CDB9", fontSize: 9, marginTop: 6 }}>AMOUNT</Text>
            <Text style={{ color: "#E9FFF8", fontSize: 20, fontWeight: "800" }}>{formatSunAsTrx(prepared.review.amountSun)} TRX</Text>
            <Text style={{ color: "#A8CDB9", fontSize: 9, marginTop: 6 }}>TRANSACTION ID</Text>
            <Text selectable style={{ color: "#D6BD83", fontSize: 9 }}>{prepared.review.txID}</Text>
            <Text style={{ color: "#A8CDB9", fontSize: 9, marginTop: 6 }}>EXPIRATION</Text>
            <Text style={{ color: "#E9FFF8", fontSize: 10 }}>{new Date(prepared.review.expiration).toLocaleString()}</Text>
          </View>
          <View style={{ height: 1, backgroundColor: "#5B5233" }} />
          <Text style={{ color: "#F1D98A", fontSize: 11, fontWeight: "800" }}>动态网络费用估算</Text>
          <Text style={{ color: "#E9FFF8", fontSize: 16, fontWeight: "800" }}>
            {formatSunAsTrx(prepared.feeEstimate.estimatedTotalFeeSun)} TRX
          </Text>
          <Text style={{ color: "#D8C99D", fontSize: 10, lineHeight: 16 }}>
            账户激活费：{formatSunAsTrx(prepared.feeEstimate.estimatedAccountActivationFeeSun)} TRX{"\n"}
            带宽相关费用：{formatSunAsTrx(prepared.feeEstimate.estimatedBandwidthFeeSun)} TRX{"\n"}
            费用来源：{prepared.feeEstimate.bandwidthPaymentSource}{"\n"}
            免费带宽余额：{prepared.feeEstimate.freeBandwidthRemaining.toString()} · 质押/代理带宽余额：{prepared.feeEstimate.stakedBandwidthRemaining.toString()}{"\n"}
            估算交易字节：{prepared.feeEstimate.estimatedTransactionBytes}
          </Text>
          <Text style={{ color: "#B7C8B4", fontSize: 9, lineHeight: 16 }}>{prepared.feeEstimate.note}</Text>
          {!prepared.feeEstimate.recipientActivated ? (
            <View style={{ padding: 10, borderRadius: 9, borderWidth: 1, borderColor: "#A56F35", backgroundColor: "#2B2112" }}>
              <Text style={{ color: "#F1D98A", fontSize: 10, fontWeight: "800" }}>收款账户尚未激活</Text>
              <Text style={{ color: "#D8C99D", fontSize: 9, lineHeight: 15 }}>
                直接转入 TRX 将触发主网账户激活费用；上方已根据链参数与带宽规则计算当前估算。请确认接收地址无误。
              </Text>
            </View>
          ) : null}
          {shieldReview ? (
            <View style={{ padding: 11, borderRadius: 10, borderWidth: 1, borderColor: "#806B3B", backgroundColor: "#211D12", gap: 5 }}>
              <Text style={{ color: "#F1D98A", fontSize: 11, fontWeight: "800" }}>NOVA Shield · {riskLevel}</Text>
              <Text style={{ color: "#F4E9C9", fontSize: 10, lineHeight: 16 }}>{shieldReview.summary}</Text>
              {shieldReview.evidence.map((item, index) => (
                <Text key={index} style={{ color: "#C9B987", fontSize: 9, lineHeight: 14 }}>• {item}</Text>
              ))}
              <Text style={{ color: "#A8CDB9", fontSize: 9, lineHeight: 14 }}>
                Shield 只提醒、不改动交易、不阻止你签名或广播。R1 表示尚未验证接收地址身份，不代表风险已排除。
              </Text>
            </View>
          ) : null}
          <TouchableOpacity onPress={() => setReviewAccepted(!reviewAccepted)} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 }}>
            <View style={{ width: 22, height: 22, borderRadius: 5, borderWidth: 1, borderColor: reviewAccepted ? "#39D9A5" : "#78998B", backgroundColor: reviewAccepted ? "#0B9A70" : "transparent", alignItems: "center", justifyContent: "center" }}>
              {reviewAccepted ? <Text style={{ color: "#032017", fontWeight: "900" }}>✓</Text> : null}
            </View>
            <Text style={{ color: "#E9FFF8", fontSize: 10, flex: 1, lineHeight: 15 }}>
              我已核对 TRON 主网、发送地址、完整接收地址、金额和费用，确认由我授权本次本地签名与广播。
            </Text>
          </TouchableOpacity>
          <TextInput
            value={signPassword}
            onChangeText={setSignPassword}
            placeholder="再次输入钱包密码以本机签名"
            placeholderTextColor="#6D8F80"
            secureTextEntry
            autoCapitalize="none"
            style={{ color: "#E9FFF8", borderWidth: 1, borderColor: "#806B3B", borderRadius: 9, padding: 12, fontSize: 12 }}
          />
          <TouchableOpacity onPress={() => void signAndBroadcast()} disabled={busy || !reviewAccepted || !signPassword} style={[buttonStyle(true), { opacity: busy || !reviewAccepted || !signPassword ? 0.5 : 1 }]}>
            {busy ? <ActivityIndicator color="#E9FFF8" /> : <Text style={{ color: "#032017", fontWeight: "900" }}>确认并在本机签名 → 广播 TRX</Text>}
          </TouchableOpacity>
          <TouchableOpacity onPress={() => { setPrepared(null); setShieldReview(null); setFlowState("edit"); setSignPassword(""); setReviewAccepted(false); }} disabled={busy} style={buttonStyle(false)}>
            <Text style={{ color: "#C8EBDD", fontWeight: "700" }}>取消并返回修改</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {flowState === "broadcast-result" && transactionId ? (
        <View style={{ gap: 10, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: "#28533E", backgroundColor: "#082319" }}>
          <Text style={{ color: "#E9FFF8", fontSize: 14, fontWeight: "800" }}>TRON 广播状态</Text>
          <Text selectable style={{ color: "#D6BD83", fontSize: 9, lineHeight: 16 }}>交易哈希：{transactionId}</Text>
          <Text style={{ color: "#A8CDB9", fontSize: 10, lineHeight: 16 }}>
            只有 SolidityNode 返回已固化交易正文且回执明确显示 SUCCESS，NOVA 才会显示执行成功。广播节点接受不等于资金已到账。
          </Text>
          <TouchableOpacity onPress={() => void checkConfirmation(transactionId)} disabled={busy} style={buttonStyle(true)}>
            {busy ? <ActivityIndicator color="#E9FFF8" /> : <Text style={{ color: "#032017", fontWeight: "800" }}>查询固化交易与执行回执</Text>}
          </TouchableOpacity>
          <TouchableOpacity onPress={() => void openExplorer(transactionId)} style={buttonStyle(false)}>
            <Text style={{ color: "#C8EBDD", fontWeight: "700" }}>在 TRONSCAN 查看</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => { setPrepared(null); setShieldReview(null); setTransactionId(""); setFlowState("edit"); setRecipientInput(""); setAmountInput(""); setReviewAccepted(false); }} style={buttonStyle(false)}>
            <Text style={{ color: "#C8EBDD", fontWeight: "700" }}>新建另一笔交易</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {!!error && <Text style={{ color: "#FF9B9B", fontSize: 10, lineHeight: 16 }}>{error}</Text>}
      {!!notice && <Text style={{ color: "#8AF0C8", fontSize: 10, lineHeight: 16 }}>{notice}</Text>}

      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={{ color: "#E9FFF8", fontSize: 12, fontWeight: "800" }}>本机 TRON 交易记录</Text>
          <TouchableOpacity onPress={() => void refreshActivities()}>
            <Text style={{ color: "#8AF0C8", fontSize: 9 }}>刷新</Text>
          </TouchableOpacity>
        </View>
        <Text style={{ color: "#78998B", fontSize: 9, lineHeight: 15 }}>
          仅显示 NOVA 在本机保存的最近 8 笔发送记录，不是完整链上账户历史。保存字段只有公开交易元数据，不含钱包秘密或签名原文。
        </Text>
        {activities.length === 0 ? (
          <Text style={{ color: "#78998B", fontSize: 10 }}>暂无本机发起记录。</Text>
        ) : activities.map((item) => (
          <View key={item.transactionId} style={{ padding: 11, borderRadius: 10, borderWidth: 1, borderColor: "#28533E", backgroundColor: "#071B13", gap: 5 }}>
            <Text style={{ color: "#E9FFF8", fontSize: 10, fontWeight: "800" }}>{formatSunAsTrx(BigInt(item.amountSun))} TRX</Text>
            <Text style={{ color: "#D6BD83", fontSize: 9 }}>{statusLabel(item.status)}</Text>
            <Text selectable style={{ color: "#8AAE9D", fontSize: 8 }}>{item.transactionId}</Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TouchableOpacity onPress={() => void checkConfirmation(item.transactionId)} disabled={busy} style={[buttonStyle(false), { flex: 1, minHeight: 36 }]}>
                <Text style={{ color: "#C8EBDD", fontSize: 9 }}>查询状态</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => void openExplorer(item.transactionId)} style={[buttonStyle(false), { flex: 1, minHeight: 36 }]}>
                <Text style={{ color: "#C8EBDD", fontSize: 9 }}>查看浏览器</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}
      </View>

      <TouchableOpacity onPress={onClose} style={{ padding: 10, alignItems: "center" }}>
        <Text style={{ color: "#75CDAE", fontSize: 11 }}>返回钱包首页</Text>
      </TouchableOpacity>
    </View>
  );
}
