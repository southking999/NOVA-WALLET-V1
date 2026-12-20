import React, { useEffect, useState } from "react";
import { ActivityIndicator, Linking, Text, TouchableOpacity, View } from "react-native";
import {
  EVM_NETWORKS,
  fetchEvmTransactionReceipt,
  formatEvmNativeBalance,
  type EvmNetworkId
} from "@nova/wallet-core";
import {
  loadLocalEvmTransactionHistory,
  updateLocalEvmTransactionActivity,
  type LocalEvmTransactionActivity
} from "./transaction-history";

function statusLabel(status: LocalEvmTransactionActivity["status"]): string {
  switch (status) {
    case "submitted": return "已提交广播 · 等待回执";
    case "uncertain": return "广播结果不确定 · 请先查哈希";
    case "confirmed": return "链上执行成功";
    case "reverted": return "已上链但执行失败";
  }
}

function shortAddress(address: string): string {
  return address.slice(0, 8) + "…" + address.slice(-6);
}

export default function ActivityCenter() {
  const [items, setItems] = useState<LocalEvmTransactionActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshingHash, setRefreshingHash] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function loadHistory() {
    setLoading(true);
    setError("");
    try {
      setItems(await loadLocalEvmTransactionHistory());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "LOCAL_ACTIVITY_LOAD_FAILED");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadHistory();
  }, []);

  async function refreshReceipt(item: LocalEvmTransactionActivity) {
    setRefreshingHash(item.transactionHash);
    setError("");
    setNotice("");
    try {
      const receipt = await fetchEvmTransactionReceipt({
        network: item.network,
        transactionHash: item.transactionHash as `0x${string}`
      });
      if (!receipt) {
        setNotice("暂未取得多个 RPC 节点一致的链上回执。交易仍可能处于待打包或节点同步阶段。");
        return;
      }
      const status = receipt.status === "success" ? "confirmed" : "reverted";
      await updateLocalEvmTransactionActivity({
        network: item.network,
        transactionHash: item.transactionHash,
        status,
        blockNumber: receipt.blockNumber.toString(),
        confirmations: receipt.confirmations.toString()
      });
      await loadHistory();
      setNotice(status === "confirmed"
        ? "已更新：交易回执显示执行成功。确认数不等同于最终性保证。"
        : "已更新：交易已经上链，但执行结果失败；网络费用仍可能产生。");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "EVM_RECEIPT_QUERY_FAILED");
    } finally {
      setRefreshingHash("");
    }
  }

  async function openExplorer(item: LocalEvmTransactionActivity) {
    try {
      await Linking.openURL(`${EVM_NETWORKS[item.network].explorerUrl}/tx/${item.transactionHash}`);
    } catch {
      setError("无法打开区块浏览器链接。");
    }
  }

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ color: "#E9FFF8", fontSize: 23, fontWeight: "800" }}>交易记录</Text>
        <TouchableOpacity onPress={() => void loadHistory()} style={{ padding: 8 }}>
          <Text style={{ color: "#8AF0C8", fontSize: 11, fontWeight: "700" }}>刷新本机记录</Text>
        </TouchableOpacity>
      </View>
      <View style={{ padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "#28533E", backgroundColor: "#082319" }}>
        <Text style={{ color: "#A8CDB9", fontSize: 10, lineHeight: 17 }}>
          这里只显示 NOVA 在本机保存的 ETH / BNB 发起记录（最多保留最近 8 笔），不是完整的链上账户历史。保存内容只有公开交易元数据，不包含助记词、私钥或钱包密码。
        </Text>
      </View>
      {loading ? (
        <View style={{ padding: 24, alignItems: "center", gap: 10 }}>
          <ActivityIndicator color="#35DDAA" />
          <Text style={{ color: "#9BB8AC", fontSize: 11 }}>读取本机交易记录…</Text>
        </View>
      ) : items.length === 0 ? (
        <View style={{ padding: 24, alignItems: "center", borderRadius: 14, borderWidth: 1, borderColor: "#28533E", backgroundColor: "#082319", gap: 8 }}>
          <Text style={{ color: "#E9FFF8", fontSize: 14, fontWeight: "800" }}>暂时没有本机发起记录</Text>
          <Text style={{ color: "#9BB8AC", fontSize: 10, textAlign: "center", lineHeight: 16 }}>完成 ETH 或 BNB 原生币广播后，NOVA 会在本机保存交易哈希和状态。</Text>
        </View>
      ) : items.map((item) => {
        const symbol = EVM_NETWORKS[item.network].currencySymbol;
        const isPending = item.status === "submitted" || item.status === "uncertain";
        return (
          <View key={item.network + ":" + item.transactionHash} style={{ padding: 14, borderRadius: 14, borderWidth: 1, borderColor: item.status === "reverted" ? "#8B554B" : "#28533E", backgroundColor: "#082319", gap: 9 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ color: "#E9FFF8", fontSize: 12, fontWeight: "800" }}>{EVM_NETWORKS[item.network].label}</Text>
              <Text style={{ color: item.status === "reverted" ? "#FF9B9B" : item.status === "confirmed" ? "#8AF0C8" : "#F1D98A", fontSize: 9 }}>{statusLabel(item.status)}</Text>
            </View>
            <Text style={{ color: "#E9FFF8", fontSize: 18, fontWeight: "800" }}>{formatEvmNativeBalance(BigInt(item.valueWei), 18)} {symbol}</Text>
            <Text style={{ color: "#9BB8AC", fontSize: 10 }}>收款方：{shortAddress(item.to)}</Text>
            <Text selectable style={{ color: "#9BB8AC", fontSize: 9, lineHeight: 15 }}>交易哈希：{item.transactionHash}</Text>
            <Text style={{ color: "#78998B", fontSize: 9 }}>本机记录时间：{new Date(item.createdAt).toLocaleString()}</Text>
            {item.blockNumber ? <Text style={{ color: "#9BB8AC", fontSize: 10 }}>区块 {item.blockNumber} · 当前确认数 {item.confirmations ?? "—"}</Text> : null}
            <View style={{ flexDirection: "row", gap: 8 }}>
              {isPending ? (
                <TouchableOpacity disabled={!!refreshingHash} onPress={() => void refreshReceipt(item)}
                  style={{ flex: 1, minHeight: 42, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: "#0B9A70", opacity: refreshingHash && refreshingHash !== item.transactionHash ? 0.5 : 1 }}>
                  {refreshingHash === item.transactionHash ? <ActivityIndicator color="#E9FFF8" /> : <Text style={{ color: "#032017", fontWeight: "800", fontSize: 10 }}>查询主网回执</Text>}
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity onPress={() => void openExplorer(item)}
                style={{ flex: 1, minHeight: 42, borderRadius: 9, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#3C8B63" }}>
                <Text style={{ color: "#C8EBDD", fontWeight: "700", fontSize: 10 }}>打开区块浏览器</Text>
              </TouchableOpacity>
            </View>
          </View>
        );
      })}
      {!!error && <Text accessibilityRole="alert" style={{ color: "#FF9B9B", fontSize: 10 }}>{error}</Text>}
      {!!notice && <Text style={{ color: "#8AF0C8", fontSize: 10, lineHeight: 16 }}>{notice}</Text>}
      <Text style={{ color: "#78998B", fontSize: 9, lineHeight: 15 }}>
        待打包、节点暂时不可用和广播部分成功是不同状态。遇到不确定状态，请先查询原交易哈希，不要直接重复发送。
      </Text>
    </View>
  );
}
