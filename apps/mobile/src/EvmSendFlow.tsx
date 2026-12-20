import React, { useState } from "react";
import { ActivityIndicator, Text, TextInput, TouchableOpacity, View } from "react-native";
import {
  broadcastPreparedEvmTransfer,
  createShieldAdvisory,
  inspectEvmTransaction,
  EVM_NETWORKS,
  fetchEvmAccountSnapshot,
  fetchEvmTransactionReceipt,
  formatEvmNativeBalance,
  prepareEvmTransfer,
  signEncryptedEvmTransaction,
  type EvmNetworkId,
  type EvmTransactionReceipt,
  type PreparedEvmTransfer
} from "@nova/wallet-core";
import { loadEncryptedSecret } from "./secure-vault-storage";
import {
  saveLocalEvmTransactionActivity,
  updateLocalEvmTransactionActivity
} from "./transaction-history";

type Props = { walletAddress: string; onClose: () => void };
type EvmShieldInspection = ReturnType<typeof inspectEvmTransaction>;
type Mode = "edit" | "preparing" | "review" | "signing" | "broadcasting" | "sent" | "checking" | "confirmed" | "uncertain";

function parseAmount(input: string): bigint {
  const value = input.trim();
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,18})?$/.test(value)) throw new Error("INVALID_AMOUNT_FORMAT");
  const parts = value.split(".");
  const whole = parts[0] ?? "0";
  const fraction = parts[1] ?? "";
  const result = BigInt(whole) * 10n ** 18n + BigInt((fraction + "0".repeat(18)).slice(0, 18));
  if (result <= 0n) throw new Error("AMOUNT_MUST_BE_POSITIVE");
  return result;
}

function formatGwei(value: bigint): string {
  const unit = 1_000_000_000n;
  const fraction = (value % unit).toString().padStart(9, "0").replace(/0+$/, "");
  return fraction ? (value / unit).toString() + "." + fraction : (value / unit).toString();
}

function explainError(cause: unknown): string {
  const code = cause instanceof Error ? cause.message : "UNKNOWN_ERROR";
  const messages: Record<string, string> = {
    INVALID_AMOUNT_FORMAT: "金额格式不正确，最多允许 18 位小数。",
    AMOUNT_MUST_BE_POSITIVE: "转账金额必须大于 0。",
    INVALID_EVM_ADDRESS: "收款地址格式不正确。",
    EVM_RPC_QUORUM_UNAVAILABLE: "主网 RPC 节点数量不足，无法形成可靠共识。",
    EVM_RPC_NO_CONSENSUS: "多个主网节点返回的数据不一致，请重新准备交易。",
    EVM_RPC_NONCE_NO_CONSENSUS: "节点对交易序号意见不一致，已停止准备。",
    EVM_RPC_CHAIN_MISMATCH: "RPC 返回的链 ID 与选择的网络不一致。",
    EVM_RPC_EIP1559_UNAVAILABLE: "当前节点不支持所需的 EIP-1559 费用数据。",
    INSUFFICIENT_FUNDS_FOR_VALUE_AND_FEE: "余额不足以支付转账金额和最高预估网络费。",
    WALLET_VAULT_NOT_FOUND: "本机没有找到加密钱包，请先创建或导入钱包。",
    REVIEW_EXPIRED: "交易预览已过期，请重新获取 nonce 和网络费用。"
  };
  if (code.startsWith("EVM_RPC_")) return "主网数据核验失败：" + code + "。请稍后重新准备交易。";
  if (code.includes("AUTH") || code.toLowerCase().includes("decrypt") || code.toLowerCase().includes("password")) return "钱包密码验证失败，请检查密码后重试。";
  return messages[code] ?? "交易未能完成：" + code;
}

export default function EvmSendFlow({ walletAddress, onClose }: Props) {
  const [network, setNetwork] = useState<EvmNetworkId>("ethereum-mainnet");
  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<Mode>("edit");
  const [prepared, setPrepared] = useState<PreparedEvmTransfer | null>(null);
  const [balanceWei, setBalanceWei] = useState<bigint | null>(null);
  const [transactionHash, setTransactionHash] = useState("");
  const [receipt, setReceipt] = useState<EvmTransactionReceipt | null>(null);
  const [shieldReview, setShieldReview] = useState<EvmShieldInspection | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const busy = ["preparing", "signing", "broadcasting", "checking"].includes(mode);
  const symbol = network === "ethereum-mainnet" ? "ETH" : "BNB";

  function clearReview() {
    setPrepared(null);
    setBalanceWei(null);
    setTransactionHash("");
    setReceipt(null);
    setShieldReview(null);
    setError("");
    setNotice("");
    setMode("edit");
  }

  async function prepareReview() {
    setError("");
    setNotice("");
    if (!/^0x[0-9a-fA-F]{40}$/.test(walletAddress)) {
      setError("当前没有可用的 EVM 钱包地址，请先创建或导入钱包。");
      return;
    }
    try {
      const value = parseAmount(amount);
      const to = recipient.trim();
      if (!/^0x[0-9a-fA-F]{40}$/.test(to)) throw new Error("INVALID_EVM_ADDRESS");
      setMode("preparing");
      const draft = { network, from: walletAddress as any, to: to as any, value, data: "0x" as any };
      const [snapshot, nextPrepared] = await Promise.all([
        fetchEvmAccountSnapshot({ network, address: walletAddress }),
        prepareEvmTransfer({ draft })
      ]);
      if (snapshot.balanceWei < value + nextPrepared.estimatedMaxFee) throw new Error("INSUFFICIENT_FUNDS_FOR_VALUE_AND_FEE");
      setBalanceWei(snapshot.balanceWei);
      setPrepared(nextPrepared);
      setShieldReview(inspectEvmTransaction({
        recipient: nextPrepared.to,
        value: nextPrepared.value,
        calldata: nextPrepared.data ?? "0x"
      }));
      setMode("review");
      setNotice("已取得主网交易参数。请逐项核对收款地址、金额、网络及费用。");
    } catch (cause) {
      setMode("edit");
      setError(explainError(cause));
    }
  }

  async function approveAndBroadcast() {
    if (!prepared) return;
    setError("");
    setNotice("");
    if (Date.now() - Date.parse(prepared.preparedAt) > 120_000) {
      setPrepared(null);
      setMode("edit");
      setError(explainError(new Error("REVIEW_EXPIRED")));
      return;
    }
    if (!password) {
      setError("请输入本机钱包密码以进行本地签名。");
      return;
    }
    try {
      setMode("signing");
      const vault = await loadEncryptedSecret();
      if (!vault) throw new Error("WALLET_VAULT_NOT_FOUND");
      const latest = await fetchEvmAccountSnapshot({ network: prepared.network, address: prepared.from });
      if (latest.balanceWei < prepared.value + prepared.estimatedMaxFee) throw new Error("INSUFFICIENT_FUNDS_FOR_VALUE_AND_FEE");
      const signed = await signEncryptedEvmTransaction({
        encryptedSecret: vault,
        password,
        transaction: {
          network: prepared.network,
          from: prepared.from,
          to: prepared.to,
          value: prepared.value,
          nonce: prepared.nonce,
          gas: prepared.gasLimit,
          maxFeePerGas: prepared.maxFeePerGas,
          maxPriorityFeePerGas: prepared.maxPriorityFeePerGas,
          data: prepared.data ?? "0x"
        }
      });
      setMode("broadcasting");
      const result = await broadcastPreparedEvmTransfer({ prepared, serializedTransaction: signed });
      setTransactionHash(result.transactionHash);
      setPassword("");
      setMode("sent");
      let historySaved = true;
      try {
        await saveLocalEvmTransactionActivity({
          network: prepared.network,
          chainId: prepared.chainId as 1 | 56,
          transactionHash: result.transactionHash,
          from: prepared.from,
          to: prepared.to,
          valueWei: prepared.value.toString(),
          createdAt: new Date().toISOString(),
          status: "submitted"
        });
      } catch {
        historySaved = false;
      }
      setNotice(
        "已取得 " + result.acceptedEndpoints + " 个 RPC 节点的广播接受结果，交易仍需等待链上回执。" +
        (historySaved ? " 已保存到本机交易记录。" : " 但本机交易记录保存失败；请立即复制并保留交易哈希。")
      );
    } catch (cause) {
      const uncertain = cause && typeof cause === "object" && "transactionHash" in cause &&
        typeof (cause as { transactionHash?: unknown }).transactionHash === "string";
      if (uncertain) {
        const uncertainHash = (cause as { transactionHash: string }).transactionHash;
        setTransactionHash(uncertainHash);
        setPassword("");
        setMode("uncertain");
        try {
          await saveLocalEvmTransactionActivity({
            network: prepared.network,
            chainId: prepared.chainId as 1 | 56,
            transactionHash: uncertainHash,
            from: prepared.from,
            to: prepared.to,
            valueWei: prepared.value.toString(),
            createdAt: new Date().toISOString(),
            status: "uncertain"
          });
        } catch {
          setNotice("本机未能保存该交易记录，请先复制交易哈希并通过区块浏览器核对。");
        }
        setError("部分节点可能已接受交易，但未达到广播共识。不要重复发送；请先查询该交易哈希。");
      } else {
        setMode("review");
        setPassword("");
        setError(explainError(cause));
      }
    }
  }

  async function checkReceipt() {
    if (!transactionHash) return;
    setMode("checking");
    setError("");
    setNotice("");
    try {
      const result = await fetchEvmTransactionReceipt({ network, transactionHash: transactionHash as any });
      if (!result) {
        setMode("sent");
        setNotice("目前尚未取得足够 RPC 节点一致的链上回执。");
        return;
      }
      setReceipt(result);
      setMode("confirmed");
      let historyUpdated = true;
      try {
        await updateLocalEvmTransactionActivity({
          network,
          transactionHash,
          status: result.status === "success" ? "confirmed" : "reverted",
          blockNumber: result.blockNumber.toString(),
          confirmations: result.confirmations.toString()
        });
      } catch {
        historyUpdated = false;
      }
      setNotice(
        (result.status === "success"
          ? "交易已执行成功。确认数仅反映当前查询结果，不等同于最终性保证。"
          : "交易已上链，但执行结果为失败；网络费用仍可能产生。") +
        (historyUpdated ? " 本机活动记录已更新。" : " 本机活动记录更新失败，请重新打开交易记录刷新。")
      );
    } catch (cause) {
      setMode("sent");
      setError(explainError(cause));
    }
  }

  const totalRequired = prepared ? prepared.value + prepared.estimatedMaxFee : 0n;
  const showReceipt = mode === "sent" || mode === "confirmed" || mode === "uncertain";

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ color: "#E9FFF8", fontSize: 23, fontWeight: "800" }}>发送原生资产</Text>
        <Text style={{ color: "#D6BD83", fontSize: 9, borderWidth: 1, borderColor: "#705B32", padding: 6, borderRadius: 20 }}>MAINNET</Text>
      </View>
      <Text style={{ color: "#9BB8AC", fontSize: 12, lineHeight: 19 }}>
        目前只开放 ETH / BNB 原生币。ERC-20 / BEP-20 Token 转账仍未接通。
      </Text>

      {(mode === "edit" || mode === "preparing") ? (
        <View style={{ gap: 12, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: "#28533E", backgroundColor: "#082319" }}>
          <Text style={{ color: "#A8CDB9", fontSize: 10, fontWeight: "800" }}>选择真实主网</Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {(["ethereum-mainnet", "bsc-mainnet"] as EvmNetworkId[]).map((id) => (
              <TouchableOpacity key={id} disabled={busy} onPress={() => { setNetwork(id); clearReview(); }}
                style={{ flex: 1, padding: 11, borderRadius: 10, borderWidth: 1, borderColor: network === id ? "#39D9A5" : "#28533E", backgroundColor: network === id ? "#10432E" : "#071A12" }}>
                <Text style={{ color: "#E9FFF8", fontSize: 11, fontWeight: "700" }}>
                  {id === "ethereum-mainnet" ? "Ethereum · ETH" : "BNB Smart Chain · BNB"}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={{ color: "#9BB8AC", fontSize: 10 }}>发送方：{walletAddress || "尚未连接钱包"}</Text>
          <Text style={{ color: "#A8CDB9", fontSize: 10, fontWeight: "700" }}>收款地址</Text>
          <TextInput value={recipient} onChangeText={(value) => { setRecipient(value); clearReview(); }}
            editable={!busy} autoCapitalize="none" autoCorrect={false} spellCheck={false}
            placeholder="0x..." placeholderTextColor="#648A77"
            style={{ color: "#E9FFF8", minHeight: 48, borderWidth: 1, borderColor: "#28533E", borderRadius: 10, paddingHorizontal: 12, backgroundColor: "#061B13" }} />
          <Text style={{ color: "#A8CDB9", fontSize: 10, fontWeight: "700" }}>发送金额（{symbol}）</Text>
          <TextInput value={amount} onChangeText={(value) => { setAmount(value); clearReview(); }}
            editable={!busy} keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor="#648A77"
            style={{ color: "#E9FFF8", minHeight: 48, borderWidth: 1, borderColor: "#28533E", borderRadius: 10, paddingHorizontal: 12, backgroundColor: "#061B13" }} />
          <TouchableOpacity accessibilityRole="button" disabled={busy || !walletAddress} onPress={() => void prepareReview()}
            style={{ minHeight: 48, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: "#0B9A70", opacity: walletAddress ? 1 : 0.5 }}>
            {busy ? <ActivityIndicator color="#E9FFF8" /> : <Text style={{ color: "#032017", fontWeight: "800" }}>获取主网费用并预览</Text>}
          </TouchableOpacity>
        </View>
      ) : null}

      {mode === "review" && prepared ? (
        <View style={{ gap: 12, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: "#806B3B", backgroundColor: "#211D12" }}>
          <Text style={{ color: "#F1D98A", fontWeight: "800", fontSize: 13 }}>请逐项核对 · 签名前预览</Text>
          {shieldReview ? (
            <View style={{ gap: 7, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: "#806B3B", backgroundColor: "#18160F" }}>
              <Text style={{ color: "#F1D98A", fontWeight: "800", fontSize: 11 }}>NOVA Shield · {createShieldAdvisory(shieldReview.riskLevel).level}</Text>
              <Text style={{ color: "#F4E9C9", fontSize: 11, lineHeight: 18 }}>{shieldReview.summary}</Text>
              {shieldReview.evidence.map((item, index) => (
                <Text key={index} style={{ color: "#C9B987", fontSize: 10, lineHeight: 16 }}>• {item}</Text>
              ))}
              <Text style={{ color: "#A8CDB9", fontSize: 9, lineHeight: 15 }}>Shield 仅提供风险提示，不修改交易，也不会阻止你签名或广播。未知内容保持 R1 未验证提醒，不代表安全。</Text>
            </View>
          ) : null}
          <Text style={{ color: "#E9FFF8", fontSize: 11 }}>网络：{EVM_NETWORKS[network].label}</Text>
          <Text style={{ color: "#E9FFF8", fontSize: 11 }}>发送方：{prepared.from}</Text>
          <Text style={{ color: "#E9FFF8", fontSize: 11 }}>收款方：{prepared.to}</Text>
          <Text style={{ color: "#E9FFF8", fontSize: 11 }}>转账金额：{formatEvmNativeBalance(prepared.value, 18)} {symbol}</Text>
          <Text style={{ color: "#E9FFF8", fontSize: 11 }}>Gas Limit：{prepared.gasLimit.toString()}</Text>
          <Text style={{ color: "#E9FFF8", fontSize: 11 }}>最高费用上限：{formatEvmNativeBalance(prepared.estimatedMaxFee, 18)} {symbol}</Text>
          <Text style={{ color: "#E9FFF8", fontSize: 11 }}>Max Fee：{formatGwei(prepared.maxFeePerGas)} Gwei</Text>
          <Text style={{ color: "#E9FFF8", fontSize: 11 }}>Priority Fee：{formatGwei(prepared.maxPriorityFeePerGas)} Gwei</Text>
          <Text style={{ color: "#E9FFF8", fontSize: 11 }}>Nonce：{prepared.nonce} · Chain ID：{prepared.chainId}</Text>
          <Text style={{ color: "#E9FFF8", fontSize: 11 }}>RPC 节点响应：{prepared.agreeingEndpoints} · 当前余额：{balanceWei === null ? "—" : formatEvmNativeBalance(balanceWei, 18)}</Text>
          <View style={{ height: 1, backgroundColor: "#66542E" }} />
          <Text style={{ color: "#F1D98A", fontWeight: "800", fontSize: 11 }}>最低需持有：{formatEvmNativeBalance(totalRequired, 18)} {symbol}</Text>
          <Text style={{ color: "#D8C99D", fontSize: 10, lineHeight: 17 }}>
            普通原生币转账，无合约调用（data = 0x）。预览有效期 2 分钟。签名只在本机执行，广播前会再次读取余额。
          </Text>
          <TextInput value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false}
            placeholder="输入本机钱包密码" placeholderTextColor="#8E805C"
            style={{ color: "#FFF7DC", minHeight: 48, borderWidth: 1, borderColor: "#806B3B", borderRadius: 10, paddingHorizontal: 12, backgroundColor: "#18160F" }} />
          <TouchableOpacity accessibilityRole="button" disabled={busy || !password} onPress={() => void approveAndBroadcast()}
            style={{ minHeight: 50, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: "#0B9A70", opacity: password ? 1 : 0.5 }}>
            {busy ? <ActivityIndicator color="#E9FFF8" /> : <Text style={{ color: "#032017", fontWeight: "800" }}>我已核对，确认签名并广播</Text>}
          </TouchableOpacity>
          <TouchableOpacity disabled={busy} onPress={clearReview} style={{ padding: 10, alignItems: "center" }}>
            <Text style={{ color: "#D8C99D", fontSize: 11 }}>取消并修改交易</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {mode === "signing" || mode === "broadcasting" || mode === "checking" ? (
        <View style={{ padding: 18, borderRadius: 14, backgroundColor: "#0A2A1D", alignItems: "center", gap: 9 }}>
          <ActivityIndicator color="#35DDAA" />
          <Text style={{ color: "#C8EBDD", fontSize: 11 }}>
            {mode === "signing" ? "正在本机解密并签名…" : mode === "broadcasting" ? "正在向多个主网 RPC 节点广播…" : "正在查询链上回执…"}
          </Text>
        </View>
      ) : null}

      {showReceipt ? (
        <View style={{ padding: 16, borderRadius: 14, borderWidth: 1, borderColor: mode === "uncertain" ? "#806B3B" : "#28694D", backgroundColor: "#0A2419", gap: 10 }}>
          <Text style={{ color: mode === "uncertain" ? "#F1D98A" : "#8AF0C8", fontSize: 13, fontWeight: "800" }}>
            {mode === "uncertain" ? "广播状态尚未取得共识" : mode === "confirmed" ? "已取得链上回执" : "已提交主网广播"}
          </Text>
          <Text selectable style={{ color: "#D5F5E5", fontSize: 10 }}>Transaction Hash: {transactionHash || "尚未取得可验证哈希"}</Text>
          {receipt ? <>
            <Text style={{ color: "#D5F5E5", fontSize: 11 }}>执行结果：{receipt.status === "success" ? "成功" : "失败"}</Text>
            <Text style={{ color: "#D5F5E5", fontSize: 11 }}>区块：{receipt.blockNumber.toString()} · 当前确认数：{receipt.confirmations.toString()}</Text>
          </> : null}
          <TouchableOpacity accessibilityRole="button" disabled={!transactionHash} onPress={() => void checkReceipt()}
            style={{ minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 10, borderWidth: 1, borderColor: "#3C8B63", backgroundColor: "#103A28", opacity: transactionHash ? 1 : 0.5 }}>
            <Text style={{ color: "#C8EBDD", fontWeight: "700", fontSize: 11 }}>查询主网交易回执</Text>
          </TouchableOpacity>
          {mode !== "uncertain" ? <TouchableOpacity onPress={clearReview} style={{ padding: 9, alignItems: "center" }}>
            <Text style={{ color: "#9BB8AC", fontSize: 11 }}>返回交易输入</Text>
          </TouchableOpacity> : null}
        </View>
      ) : null}

      {!!error && <Text accessibilityRole="alert" style={{ color: "#FF9B9B", fontSize: 11, lineHeight: 18 }}>{error}</Text>}
      {!!notice && <Text style={{ color: "#8AF0C8", fontSize: 11, lineHeight: 18 }}>{notice}</Text>}
      <TouchableOpacity disabled={busy} onPress={onClose} style={{ padding: 10, alignItems: "center" }}>
        <Text style={{ color: "#75CDAE", fontSize: 11 }}>返回钱包首页</Text>
      </TouchableOpacity>
      <Text style={{ color: "#78998B", fontSize: 9, lineHeight: 15 }}>
        此模块仅处理 ETH / BNB 原生币。Token 合约转账、多签、交易替换与完整最终性监控尚未开放。开发预览请勿存入真钱。
      </Text>
    </View>
  );
}
