"use client";

import { useState } from "react";

type Section = "overview" | "assets" | "send" | "receive" | "swap" | "activity" | "shield";

const navigation: Array<{ id: Section; label: string; icon: string }> = [
  { id: "overview", label: "总览", icon: "⌂" },
  { id: "assets", label: "资产", icon: "◈" },
  { id: "send", label: "发送", icon: "↗" },
  { id: "receive", label: "收款", icon: "↙" },
  { id: "swap", label: "兑换（暂未开放）", icon: "⇄" },
  { id: "activity", label: "记录", icon: "◷" },
  { id: "shield", label: "Shield", icon: "◇" }
];

const plannedNetworks = [
  { symbol: "BTC", name: "Bitcoin", note: "UTXO 主网" },
  { symbol: "ETH", name: "Ethereum", note: "EVM · Chain ID 1" },
  { symbol: "BNB", name: "BNB Chain", note: "EVM · Chain ID 56" },
  { symbol: "TRX", name: "TRON", note: "TRON 主网" },
  { symbol: "XRP", name: "XRP Ledger", note: "XRPL 主网" },
  { symbol: "SOL", name: "Solana", note: "Solana 主网" },
  { symbol: "XLM", name: "Stellar", note: "Stellar Public Network" }
];

function shortAddress(value: string): string {
  if (value.length < 18) return value;
  return value.slice(0, 10) + "…" + value.slice(-8);
}

export default function WalletWorkspace({ address, onLock }: { address: string; onLock: () => void }) {
  const [active, setActive] = useState<Section>("overview");
  const [swapAmount, setSwapAmount] = useState("100");
  const [destination, setDestination] = useState(address);
  const [sendAmount, setSendAmount] = useState("");
  const current = navigation.find((item) => item.id === active)?.label ?? "总览";

  const overview = (
    <div className="workspace-stack">
      <div className="workspace-hero">
        <div>
          <span className="workspace-eyebrow">PORTFOLIO VALUE</span>
          <div className="workspace-balance">—</div>
          <span className="workspace-muted">实时余额服务尚未接入 · 不显示估算或模拟余额</span>
        </div>
        <div className="workspace-network-state"><i /> 本地密钥库已解锁</div>
      </div>
      <div className="workspace-quick-actions">
        <button type="button" onClick={() => setActive("send")}><span>↗</span>发送</button>
        <button type="button" onClick={() => setActive("receive")}><span>↙</span>收款</button>
        <button type="button" onClick={() => setActive("swap")}><span>⇄</span>兑换</button>
        <button type="button" onClick={() => setActive("assets")}><span>◈</span>资产</button>
      </div>
      <article className="workspace-card">
        <div className="workspace-card-heading"><div><span className="workspace-eyebrow">ACCOUNT 01</span><h3>我的 EVM 钱包</h3></div><span className="workspace-tag">本地生成</span></div>
        <code className="workspace-address">{address}</code>
        <div className="workspace-card-actions">
          <button type="button" className="workspace-secondary" onClick={() => void navigator.clipboard?.writeText(address)}>复制地址</button>
          <span>非托管 · 私钥不上传服务器</span>
        </div>
      </article>
      <section>
        <div className="workspace-section-heading"><div><h3>多链资产布局</h3><p>V1 产品范围规划 · 并非全部网络已接入</p></div><span className="workspace-tag">7 MAINNETS</span></div>
        <div className="workspace-network-grid">
          {plannedNetworks.map((network) => (
            <article className="workspace-network-card" key={network.symbol}>
              <span className="workspace-network-symbol">{network.symbol}</span>
              <span className="workspace-network-copy"><strong>{network.name}</strong><small>{network.note}</small></span>
              <span className="workspace-pending">待验收</span>
            </article>
          ))}
        </div>
      </section>
      <div className="workspace-warning"><strong>主网使用提示</strong><p>当前工作区只完成本地 EVM 钱包创建、导入与地址显示。余额读取、各链收款地址、转账签名和广播尚未通过主网验收，请暂勿向此预览版本充值。</p></div>
    </div>
  );

  const assets = (
    <div className="workspace-stack">
      <div className="workspace-page-intro"><span className="workspace-eyebrow">YOUR PORTFOLIO</span><h2>资产</h2><p>只展示真实链上余额与已验证代币。当前尚未连接主网资产索引。</p></div>
      <div className="workspace-empty"><span>◈</span><strong>资产数据暂未接入</strong><p>余额、Token 合约地址、精度、价格来源及更新时间将在真实数据源完成验证后显示。不会填充演示币或虚构余额。</p></div>
      <div className="workspace-warning"><strong>代币识别原则</strong><p>以链 ID 与合约地址识别 Token，不以名称、图标、价格或流动性判断代币身份。</p></div>
    </div>
  );

  const send = (
    <div className="workspace-stack">
      <div className="workspace-page-intro"><span className="workspace-eyebrow">ON-CHAIN TRANSFER</span><h2>发送资产</h2><p>收款地址和网络必须匹配。签名前将完整展示交易与费用。</p></div>
      <div className="workspace-card workspace-form-card">
        <label>发送网络<select defaultValue="ethereum"><option value="ethereum">Ethereum Mainnet</option><option value="tron">TRON Mainnet</option><option value="bsc">BNB Smart Chain</option></select></label>
        <label>资产<select defaultValue="eth"><option value="eth">ETH · 原生资产</option><option value="usdt">USDT · 合约代币</option></select></label>
        <label>收款地址<input placeholder="输入收款方地址" autoComplete="off" /></label>
        <label>发送数量<input value={sendAmount} onChange={(event) => setSendAmount(event.target.value)} inputMode="decimal" placeholder="0.00" /></label>
        <div className="workspace-inline-note">网络费用、预计到账和交易数据将在真实主网 RPC 与签名流程接通后计算。</div>
        <button type="button" className="workspace-primary" disabled>发送功能待主网验收</button>
      </div>
    </div>
  );

  const receive = (
    <div className="workspace-stack">
      <div className="workspace-page-intro"><span className="workspace-eyebrow">RECEIVE ASSETS</span><h2>收款</h2><p>核对网络后再分享地址。不同链的地址格式与兼容规则不可混用。</p></div>
      <div className="workspace-card workspace-form-card">
        <label>收款网络<select defaultValue="ethereum"><option value="ethereum">Ethereum Mainnet · EVM</option><option value="tron" disabled>TRON · 地址尚未接入</option><option value="bitcoin" disabled>Bitcoin · 地址尚未接入</option></select></label>
        <span className="workspace-field-label">当前本地 EVM 地址</span>
        <code className="workspace-address">{address}</code>
        <button type="button" className="workspace-secondary" onClick={() => void navigator.clipboard?.writeText(address)}>复制地址</button>
      </div>
      <div className="workspace-warning"><strong>暂勿充值</strong><p>这只是本地钱包派生出的 EVM 地址展示。Ethereum 主网收款监测、代币兼容性和入账验收完成前，请勿转入真实资产。</p></div>
    </div>
  );

  const swap = (
    <div className="workspace-stack">
      <div className="workspace-page-intro"><span className="workspace-eyebrow">NOVA SWAP</span><h2>跨链兑换</h2><p>在钱包内选择来源资产、目标网络及最终收款地址。成交前必须取得实时可执行报价。</p></div>
      <div className="workspace-card workspace-swap-card">
        <div className="workspace-swap-label"><span>支付 · FROM</span><span className="workspace-tag">TRON 主网</span></div>
        <div className="workspace-swap-asset"><div><strong>USDT</strong><small>TRC20 · Tether</small></div><input aria-label="USDT amount" inputMode="decimal" value={swapAmount} onChange={(event) => setSwapAmount(event.target.value)} /></div>
        <div className="workspace-swap-divider"><span>⇅</span></div>
        <div className="workspace-swap-label"><span>接收 · TO</span><span className="workspace-tag">Ethereum 主网</span></div>
        <div className="workspace-swap-asset"><div><strong>ETH</strong><small>原生 ETH · Ethereum</small></div><strong className="workspace-output-placeholder">等待实时报价</strong></div>
        <label className="workspace-destination">最终 ETH 收款地址（0x）<input value={destination} onChange={(event) => setDestination(event.target.value)} spellCheck={false} autoComplete="off" /></label>
        <div className="workspace-fee-list">
          <div><span>兑换路径</span><strong>THORChain 优先验证 · 0x 备用</strong></div>
          <div><span>预计到账 / 最低到账</span><strong>尚无实时报价</strong></div>
          <div><span>网络费 / 流动性费</span><strong>待报价返回</strong></div>
          <div><span>NOVA 服务费</span><strong>未启用 · 费用须提前披露</strong></div>
        </div>
        <button type="button" className="workspace-primary" disabled>实时报价接口尚未接入</button>
        <p className="workspace-small-note">此页面为功能界面，不代表已能执行兑换。来源钱包连接、TRON 能量/带宽、目标链出站费用、路由流动性、最低到账量和最终签名都必须在每笔交易中重新核验。</p>
      </div>
      <div className="workspace-provider-grid">
        <article><span className="workspace-provider-logo">THOR</span><div><strong>THORChain</strong><p>优先验证：原生 TRON USDT → Ethereum ETH，可指定 0x 最终收款地址。</p></div><span className="workspace-pending">待集成</span></article>
        <article><span className="workspace-provider-logo">0x</span><div><strong>0x Cross-Chain</strong><p>备用聚合：TRON 来源与 EVM 目标；按实际报价选择 Relay 路由，不启用 NEAR Intents。</p></div><span className="workspace-pending">待集成</span></article>
      </div>
    </div>
  );

  const activity = (
    <div className="workspace-stack">
      <div className="workspace-page-intro"><span className="workspace-eyebrow">TRANSACTION HISTORY</span><h2>交易记录</h2><p>按链记录发送、收款、兑换及最终确认状态。</p></div>
      <div className="workspace-empty"><span>◷</span><strong>交易记录服务尚未接入</strong><p>不会显示模拟交易。接入后将处理区块确认、重组、失败恢复和跨链最终到账状态。</p></div>
    </div>
  );

  const shield = (
    <div className="workspace-stack">
      <div className="workspace-page-intro"><span className="workspace-eyebrow">NOVA SHIELD</span><h2>安全中心</h2><p>Shield 负责给出风险证据与提示，最终操作权始终属于用户。</p></div>
      <article className="workspace-shield-level"><span>R1</span><div><strong>未知 / 未验证合约 · 普通提醒</strong><p>未知合约默认 R1 常规安全提示。单凭资料缺失或无法解析，不自动升高风险。</p></div></article>
      <article className="workspace-shield-level medium"><span>R2</span><div><strong>存在额外风险证据</strong><p>展示证据来源、时间和置信度，提供谨慎提醒。</p></div></article>
      <article className="workspace-shield-level high"><span>R3</span><div><strong>强风险证据</strong><p>有强证据时强化提醒，不把间接关联当作直接定罪。</p></div></article>
      <div className="workspace-warning"><strong>不可越权边界</strong><p>Shield 不得阻止收款、付款、转账、签名或广播；不得冻结资产、自动拒绝或修改交易 payload。安全提示不得替代用户决定。</p></div>
    </div>
  );

  const views = {
    overview,
    assets,
    send,
    receive,
    swap,
    activity,
    shield
  };

  return (
    <section className="workspace-shell">
      <aside className="workspace-sidebar">
        <div className="workspace-sidebar-title"><span>N</span><div><strong>NOVA WALLET</strong><small>NON-CUSTODIAL</small></div></div>
        <div className="workspace-sidebar-caption">WALLET MENU</div>
        <nav className="workspace-navigation" aria-label="钱包导航">
          {navigation.map((item) => (
            <button type="button" key={item.id} className={active === item.id ? "workspace-nav-item active" : "workspace-nav-item"} onClick={() => setActive(item.id)} aria-current={active === item.id ? "page" : undefined}>
              <span>{item.icon}</span>{item.label}
            </button>
          ))}
        </nav>
        <div className="workspace-account-mini"><span className="workspace-account-avatar">01</span><div><strong>Account 01</strong><small>{shortAddress(address)}</small></div></div>
        <button type="button" className="workspace-lock" onClick={onLock}>锁定钱包</button>
      </aside>
      <div className="workspace-main">
        <header className="workspace-topbar">
          <div><span className="workspace-eyebrow">NOVA / WALLET</span><h1>{current}</h1></div>
          <div className="workspace-topbar-status"><i /> 本地预览 · 主网功能待验收</div>
        </header>
        {views[active]}
        <footer className="workspace-footer"><span>NOVA WALLET V1</span><span>YOUR KEYS · YOUR CONTROL</span></footer>
      </div>
    </section>
  );
}
