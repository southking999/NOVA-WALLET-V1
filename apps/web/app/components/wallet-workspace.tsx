"use client";

import { useState } from "react";

type Section = "overview" | "assets" | "send" | "receive" | "activity" | "shield";

const navigation: Array<{ id: Section; label: string; icon: string }> = [
  { id: "overview", label: "总览", icon: "⌂" },
  { id: "assets", label: "资产", icon: "◈" },
  { id: "send", label: "发送", icon: "↗" },
  { id: "receive", label: "收款", icon: "↙" },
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

  const activity = (
    <div className="workspace-stack">
      <div className="workspace-page-intro"><span className="workspace-eyebrow">TRANSACTION HISTORY</span><h2>交易记录</h2><p>按链记录发送、收款及最终确认状态。</p></div>
      <div className="workspace-empty"><span>◷</span><strong>交易记录服务尚未接入</strong><p>不会显示模拟交易。接入后将处理区块确认、重组、失败恢复和跨链最终到账状态。</p></div>
    </div>
  );

  const shield = (
    <div className="workspace-stack">
      <div className="workspace-page-intro"><span className="workspace-eyebrow">NOVA SHIELD / LOCAL SAFETY ASSISTANT</span><h2>安全中心</h2><p>去中心化、本地运行的钱包安全辅助系统。提供风险证据、警示和有限提醒；不接管钱包，也不限制用户的一般操作。</p></div>
      <section className="workspace-card" style={{ border: "2px solid rgba(224,185,96,.7)", background: "linear-gradient(145deg,#173b25,#092314)" }}>
        <div className="workspace-card-heading"><div><span className="workspace-eyebrow">YOUR WALLET · YOUR DECISION</span><h3>NOVA Shield 的权限边界</h3></div><span className="workspace-tag">LOCAL ASSISTANT</span></div>
        <p>Shield 在本地钱包可观察的请求边界提供辅助风险评估。风险检查不需要取得助记词、私钥或钱包解密密码。</p>
        <div className="workspace-shield-level"><span>01</span><div><strong>风险提示与证据说明</strong><p>对网站、DApp、合约、授权和交易提供风险级别、证据来源与判断依据。未知或证据不足的对象采用 R1 普通提醒。</p></div></div>
        <div className="workspace-shield-level medium"><span>02</span><div><strong>永久 / 无限权限授权的 30 秒提醒</strong><p>仅针对可能赋予合约长期、无限额度或广泛资产控制权限的授权请求，提供明确的 30 秒额外审阅提醒；不是普通转账锁，也不是自动拒绝。</p></div></div>
        <div className="workspace-shield-level"><span>03</span><div><strong>用户始终拥有最终决定权</strong><p>提醒不会冻结资产、擅自取消请求、修改交易内容或永久阻止操作。用户仍可自行决定是否继续。</p></div></div>
      </section>
      <article className="workspace-shield-level"><span>R1</span><div><strong>未知 / 未验证合约 · 普通提醒</strong><p>资料缺失或无法验证不代表恶意，也不代表安全；只提供常规提醒。</p></div></article>
      <article className="workspace-shield-level medium"><span>R2</span><div><strong>存在额外风险证据</strong><p>展示证据来源、时间和置信度，提供谨慎提醒。</p></div></article>
      <article className="workspace-shield-level high"><span>R3</span><div><strong>强风险证据</strong><p>有强风险证据时强化警示，但不把间接关联当作直接定罪。</p></div></article>
      <div className="workspace-empty"><span>◇</span><strong>本地安全评估记录尚未接入</strong><p>当前版本尚未连接本地事件存储和真实风险评估引擎，因此这里不会虚构扫描记录、风险数量或拦截次数。</p></div>
      <div className="workspace-warning"><strong>明确承诺：Shield 不限制你的钱包行为</strong><p>不阻止收款、付款、转账、连接 DApp、签名或广播；不冻结资产，不自动拒绝用户授权的操作。协议本身无效或交易无法广播时，由钱包核心按链规则报告错误，那不是 Shield 越权拦截。</p></div>
    </div>
  );

  const views = {
    overview,
    assets,
    send,
    receive,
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
