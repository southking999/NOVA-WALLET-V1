import React, { useMemo, useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { qrcode } from "qrcode-generator";
import * as Clipboard from "expo-clipboard";
import { EVM_NETWORKS, type EvmNetworkId } from "@nova/wallet-core";

type Props = {
  walletAddress: string;
  network: EvmNetworkId;
  onNetworkChange: (network: EvmNetworkId) => void;
  onClose: () => void;
};

function isEvmAddress(value: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(value);
}

export default function ReceiveCenter({ walletAddress, network, onNetworkChange, onClose }: Props) {
  const [notice, setNotice] = useState("");
  const config = EVM_NETWORKS[network];
  const paymentUri = useMemo(() =>
    isEvmAddress(walletAddress) ? `ethereum:${walletAddress}@${config.chainId}` : "",
    [walletAddress, config.chainId]
  );

  const qrRows = useMemo(() => {
    if (!paymentUri) return [];
    const code = qrcode(0, "M");
    code.addData(paymentUri);
    code.make();
    const count = code.getModuleCount();
    return Array.from({ length: count }, (_, row) =>
      Array.from({ length: count }, (_, column) => code.isDark(row, column))
    );
  }, [paymentUri]);

  async function copy(value: string, label: string) {
    try {
      await Clipboard.setStringAsync(value);
      setNotice(label + "已复制到剪贴板。");
    } catch {
      setNotice("复制失败，请长按地址手动复制。");
    }
  }

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ color: "#E9FFF8", fontSize: 23, fontWeight: "800" }}>接收资产</Text>
        <Text style={{ color: "#D6BD83", fontSize: 9, borderWidth: 1, borderColor: "#705B32", padding: 6, borderRadius: 20 }}>MAINNET</Text>
      </View>
      <Text style={{ color: "#9BB8AC", fontSize: 12, lineHeight: 19 }}>
        选择收款网络后展示本地生成的支付二维码。请让付款方使用相同网络；二维码不会发起交易，也不包含金额。
      </Text>

      <View style={{ flexDirection: "row", gap: 8 }}>
        {(["ethereum-mainnet", "bsc-mainnet"] as EvmNetworkId[]).map((id) => (
          <TouchableOpacity key={id} onPress={() => { onNetworkChange(id); setNotice(""); }}
            style={{ flex: 1, padding: 11, borderRadius: 10, borderWidth: 1, borderColor: network === id ? "#39D9A5" : "#28533E", backgroundColor: network === id ? "#10432E" : "#071A12" }}>
            <Text style={{ color: "#E9FFF8", fontSize: 11, fontWeight: "700" }}>
              {id === "ethereum-mainnet" ? "Ethereum · ETH" : "BNB Smart Chain · BNB"}
            </Text>
            <Text style={{ color: "#9BB8AC", fontSize: 9, marginTop: 4 }}>Chain ID {EVM_NETWORKS[id].chainId}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={{ alignItems: "center", gap: 12, padding: 18, borderRadius: 18, borderWidth: 1, borderColor: "#28533E", backgroundColor: "#082319" }}>
        <Text style={{ color: "#A8CDB9", fontSize: 10, fontWeight: "800" }}>{config.label.toUpperCase()} · RECEIVE ADDRESS</Text>
        {paymentUri ? (
          <View style={{ backgroundColor: "#FFFFFF", padding: 12, borderRadius: 12 }}>
            <View style={{ width: 224, height: 224, backgroundColor: "#FFFFFF" }}>
              {qrRows.map((row, rowIndex) => (
                <View key={rowIndex} style={{ flex: 1, flexDirection: "row" }}>
                  {row.map((dark, columnIndex) => (
                    <View key={columnIndex} style={{ flex: 1, backgroundColor: dark ? "#03140E" : "#FFFFFF" }} />
                  ))}
                </View>
              ))}
            </View>
          </View>
        ) : (
          <View style={{ width: 248, height: 248, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: "#0D3022" }}>
            <Text style={{ color: "#D8C99D", fontSize: 12 }}>请先创建或导入钱包</Text>
          </View>
        )}
        <Text selectable style={{ color: "#E9FFF8", fontSize: 11, lineHeight: 20, textAlign: "center" }}>
          {walletAddress || "尚未连接钱包"}
        </Text>
        <TouchableOpacity accessibilityRole="button" disabled={!paymentUri} onPress={() => void copy(walletAddress, "收款地址")}
          style={{ minHeight: 46, width: "100%", borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: "#0B9A70", opacity: paymentUri ? 1 : 0.5 }}>
          <Text style={{ color: "#032017", fontWeight: "800" }}>复制收款地址</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" disabled={!paymentUri} onPress={() => void copy(paymentUri, "EIP-681 收款链接")}
          style={{ minHeight: 42, width: "100%", borderRadius: 11, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#3C8B63", opacity: paymentUri ? 1 : 0.5 }}>
          <Text style={{ color: "#C8EBDD", fontWeight: "700", fontSize: 11 }}>复制链专属支付链接</Text>
        </TouchableOpacity>
      </View>

      <View style={{ padding: 14, borderRadius: 12, borderWidth: 1, borderColor: "#806B3B", backgroundColor: "#211D12", gap: 6 }}>
        <Text style={{ color: "#F1D98A", fontSize: 11, fontWeight: "800" }}>收款前核对</Text>
        <Text style={{ color: "#D8C99D", fontSize: 10, lineHeight: 17 }}>
          只接收当前选择网络上的原生资产。ETH 地址和 BNB 地址形式相同，但网络不同；付款方选错网络可能导致资金无法按预期到账。请先小额核验对方钱包支持的网络。
        </Text>
        <Text style={{ color: "#9BB8AC", fontSize: 9, lineHeight: 15 }}>
          二维码由 NOVA 在本机生成，采用 ethereum:address@chainId 格式；不依赖第三方二维码服务器。
        </Text>
      </View>

      {!!notice && <Text style={{ color: "#8AF0C8", fontSize: 11 }}>{notice}</Text>}
      <TouchableOpacity onPress={onClose} style={{ padding: 10, alignItems: "center" }}>
        <Text style={{ color: "#75CDAE", fontSize: 11 }}>返回钱包首页</Text>
      </TouchableOpacity>
    </View>
  );
}
