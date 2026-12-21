"use client";

import WalletWorkspace from "./components/wallet-workspace";
import { useEffect, useState } from "react";
import {
  createEvmWallet,
  deriveEvmAddress,
  importEvmWallet,
  loadEncryptedVault,
  saveEncryptedVault,
  unlockEvmWallet,
  type EncryptedSecret
} from "@nova/wallet-core";

type Screen = "loading" | "welcome" | "create" | "backup" | "verify" | "import" | "unlock" | "wallet";
type Tab = "overview" | "assets" | "shield" | "settings";

const CHAINS = [
  { symbol: "BTC", name: "Bitcoin", network: "Bitcoin Mainnet", note: "原生模块与地址流程待验收", color: "bitcoin" },
  { symbol: "ETH", name: "Ethereum", network: "Ethereum Mainnet", note: "本地 EVM 账户已接入 · 余额只读", color: "ethereum" },
  { symbol: "BNB", name: "BNB Chain", network: "BNB Smart Chain Mainnet", note: "链 ID 56 · 交易流程待接入", color: "bnb" },
  { symbol: "TRX", name: "TRON", network: "TRON Mainnet", note: "原生模块与签名流程待验收", color: "tron" },
  { symbol: "XRP", name: "XRP Ledger", network: "XRP Ledger Mainnet", note: "Memo / 标签与储备规则待接入", color: "xrp" },
  { symbol: "SOL", name: "Solana", network: "Solana Mainnet", note: "SPL / Token-2022 流程待接入", color: "solana" },
  { symbol: "XLM", name: "Stellar", network: "Stellar Public Network", note: "Memo / 发行方规则待接入", color: "stellar" }
] as const;

function challengePositions(wordCount: number): number[] {
  const values = new Set<number>();
  const random = new Uint32Array(1);
  while (values.size < 3) {
    crypto.getRandomValues(random);
    values.add(random[0]! % wordCount);
  }
  return [...values].sort((a, b) => a - b);
}

function BrandMark() {
  return <span className="brand-mark" aria-hidden="true"><span>N</span></span>;
}

function QuickAction({ glyph, label, disabled = false, onClick }: { glyph: string; label: string; disabled?: boolean; onClick?: () => void }) {
  return (
    <button className={"quick-action" + (disabled ? " is-disabled" : "")} onClick={onClick} disabled={disabled} type="button">
      <span className="quick-icon">{glyph}</span>
      <span>{label}</span>
    </button>
  );
}

export default function Home() {
  const [screen, setScreen] = useState<Screen>("loading");
  const [tab, setTab] = useState<Tab>("overview");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [phraseInput, setPhraseInput] = useState("");
  const [pendingPhrase, setPendingPhrase] = useState("");
  const [pendingVault, setPendingVault] = useState<EncryptedSecret | null>(null);
  const [positions, setPositions] = useState<number[]>([]);
  const [answers, setAnswers] = useState<string[]>(["", "", ""]);
  const [address, setAddress] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [hasVault, setHasVault] = useState(false);

  useEffect(() => {
    let active = true;
    loadEncryptedVault()
      .then((vault) => {
        if (!active) return;
        setHasVault(Boolean(vault));
        setScreen(vault ? "unlock" : "welcome");
      })
      .catch(() => {
        if (!active) return;
        setError("无法打开本地钱包存储。请使用支持 IndexedDB 的现代浏览器。");
        setScreen("welcome");
      });
    return () => { active = false; };
  }, []);

  function resetMessages() {
    setError("");
    setNotice("");
  }

  function beginNewWallet() {
    resetMessages();
    setPassword("");
    setConfirmPassword("");
    setTab("overview");
    setScreen("create");
  }

  function beginImport() {
    resetMessages();
    setPassword("");
    setPhraseInput("");
    setTab("overview");
    setScreen("import");
  }

  async function beginCreate() {
    resetMessages();
    if (password.length < 12) {
      setError("钱包密码至少需要 12 个字符。");
      return;
    }
    if (password !== confirmPassword) {
      setError("两次输入的密码不一致。");
      return;
    }
    try {
      const created = await createEvmWallet(password);
      setPendingPhrase(created.recoveryPhrase);
      setPendingVault(created.encryptedSecret);
      setPositions(challengePositions(created.recoveryPhrase.split(" ").length));
      setAnswers(["", "", ""]);
      setScreen("backup");
    } catch {
      setError("钱包创建失败。请检查浏览器加密功能后重试。");
    }
  }

  async function confirmBackup() {
    resetMessages();
    const words = pendingPhrase.split(" ");
    const correct = positions.every((position, index) =>
      (answers[index] ?? "").trim().toLowerCase() === words[position]
    );
    if (!correct) {
      setError("有助记词未匹配，请核对备份内容。");
      return;
    }
    if (!pendingVault) {
      setError("钱包创建会话已过期，请重新开始。");
      return;
    }
    try {
      await saveEncryptedVault(pendingVault);
      setAddress(deriveEvmAddress(pendingPhrase));
      setHasVault(true);
      setPendingPhrase("");
      setPendingVault(null);
      setPassword("");
      setConfirmPassword("");
      setScreen("wallet");
      setTab("overview");
      setNotice("钱包已创建。加密钱包数据保存在此浏览器本地。");
    } catch {
      setError("无法在本地保存加密钱包。助记词尚未保存。");
    }
  }

  async function importWallet() {
    resetMessages();
    if (password.length < 12) {
      setError("钱包密码至少需要 12 个字符。");
      return;
    }
    try {
      const imported = await importEvmWallet(phraseInput, password);
      await saveEncryptedVault(imported.encryptedSecret);
      setAddress(imported.address);
      setPhraseInput("");
      setPassword("");
      setHasVault(true);
      setScreen("wallet");
      setTab("overview");
      setNotice("钱包已导入，并在此浏览器本地加密保存。");
    } catch {
      setError("导入失败。请检查助记词及密码。");
    }
  }

  async function unlockWallet() {
    resetMessages();
    try {
      const vault = await loadEncryptedVault();
      if (!vault) {
        setHasVault(false);
        setScreen("welcome");
        setError("未找到本地钱包。请创建或导入钱包。");
        return;
      }
      const unlocked = await unlockEvmWallet(vault, password);
      setAddress(unlocked.address);
      setPassword("");
      setScreen("wallet");
      setTab("overview");
    } catch {
      setError("解锁失败。请检查密码，或使用助记词恢复钱包。");
    }
  }

  function lockWallet() {
    setAddress("");
    setPassword("");
    resetMessages();
    setTab("overview");
    setScreen("unlock");
  }

  async function copyAddress() {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setNotice("地址已复制。");
    } catch {
      setNotice("当前浏览器无法访问剪贴板。");
    }
  }

  const walletReady = screen === "wallet";
  const flowScreen = ["create", "backup", "verify", "import", "unlock"].includes(screen);

  function renderFlow() {
    if (screen === "create") return (
      <section className="flow-card">
        <button className="back-link" onClick={() => { resetMessages(); setScreen("welcome"); }}>← 返回总览</button>
        <div className="section-kicker">LOCAL KEY VAULT / 01</div>
        <h2>创建 NOVA 钱包</h2>
        <p className="lead">设置一个强密码，用于在本设备本地加密保护助记词。</p>
        <label className="field-label">钱包密码</label>
        <input className="wallet-input" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="至少 12 个字符" />
        <label className="field-label">确认密码</label>
        <input className="wallet-input" type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="再次输入密码" />
        <button className="primary-button full-button" onClick={beginCreate}>生成恢复助记词 <span>↗</span></button>
        <p className="footnote">当前这一步仅创建 EVM 本地账户。其他六条链会在原生内核验证后接入，界面不会伪装成已经完成。</p>
      </section>
    );

    if (screen === "backup") return (
      <section className="flow-card">
        <div className="section-kicker">LOCAL KEY VAULT / 02</div>
        <h2>离线备份恢复助记词</h2>
        <p className="lead">按顺序抄写这 12 个单词，并存放在安全的离线位置。任何获得助记词的人都能控制钱包。</p>
        <div className="phrase-grid">
          {pendingPhrase.split(" ").map((word, index) => <div className="phrase-word" key={index}><span>{index + 1}</span><strong>{word}</strong></div>)}
        </div>
        <div className="warning-note"><strong>安全提醒</strong><span>不要截图、发送给任何人，或存储在云端笔记中。</span></div>
        <button className="primary-button full-button" onClick={() => { resetMessages(); setScreen("verify"); }}>我已离线抄写</button>
      </section>
    );

    if (screen === "verify") return (
      <section className="flow-card">
        <div className="section-kicker">LOCAL KEY VAULT / 03</div>
        <h2>验证助记词备份</h2>
        <p className="lead">请填写指定位置的单词，确认备份顺序正确。</p>
        <div className="verify-grid">
          {positions.map((position, index) => (
            <label className="verify-field" key={position}>
              <span>第 {position + 1} 个单词</span>
              <input className="wallet-input" value={answers[index] ?? ""} onChange={(event) => setAnswers((current) => current.map((value, i) => i === index ? event.target.value : value))} autoComplete="off" />
            </label>
          ))}
        </div>
        <button className="primary-button full-button" onClick={confirmBackup}>验证并保存钱包 <span>↗</span></button>
      </section>
    );

    if (screen === "import") return (
      <section className="flow-card">
        <button className="back-link" onClick={() => { resetMessages(); setScreen("welcome"); }}>← 返回总览</button>
        <div className="section-kicker">LOCAL KEY VAULT / IMPORT</div>
        <h2>导入现有钱包</h2>
        <p className="lead">助记词仅在本地处理，用于推导 EVM 地址并加密保存。</p>
        <label className="field-label">恢复助记词</label>
        <textarea className="wallet-input phrase-input" rows={4} value={phraseInput} onChange={(event) => setPhraseInput(event.target.value)} placeholder="输入 12 或 24 个单词，以空格分隔" autoComplete="off" spellCheck={false} />
        <label className="field-label">新钱包密码</label>
        <input className="wallet-input" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="至少 12 个字符" />
        <button className="primary-button full-button" onClick={importWallet}>本地加密并导入 <span>↗</span></button>
        <p className="footnote">仅在你信任的设备和浏览器中输入恢复助记词。</p>
      </section>
    );

    if (screen === "unlock") return (
      <section className="flow-card unlock-card">
        <div className="lock-orb"><span>✦</span></div>
        <div className="section-kicker">WELCOME BACK</div>
        <h2>解锁你的 NOVA 钱包</h2>
        <p className="lead">加密钱包只保存在此浏览器。NOVA 服务器不会接收你的助记词或私钥。</p>
        <label className="field-label">钱包密码</label>
        <input className="wallet-input" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void unlockWallet(); }} placeholder="输入钱包密码" />
        <button className="primary-button full-button" onClick={unlockWallet}>解锁钱包 <span>↗</span></button>
        <button className="back-link" onClick={beginImport}>使用助记词恢复</button>
      </section>
    );

    return null;
  }

  function renderOverview() {
    return (
      <div className="dashboard-grid">
        <div className="main-column">
          <section className="portfolio-hero">
            <div className="hero-copy">
              <div className="section-kicker">NOVA WALLET / YOUR WEB3 LIFE</div>
              <h1>更安全。更自由。<br /><em>更强大。</em></h1>
              <p>多链资产，由你掌控。</p>
              <div className="portfolio-value">
                <span>总资产估值 (USD)</span>
                <strong>— — —</strong>
                <small>等待七链资产与实时价格完成接入，不展示模拟余额</small>
              </div>
              {!walletReady ? (
                <div className="hero-buttons">
                  <button className="primary-button" onClick={beginNewWallet}>创建钱包 <span>↗</span></button>
                  <button className="ghost-button" onClick={beginImport}>导入钱包</button>
                </div>
              ) : (
                <div className="hero-buttons">
                  <button className="primary-button" onClick={() => setTab("assets")}>查看钱包资产 <span>↗</span></button>
                  <button className="ghost-button" onClick={copyAddress}>复制 EVM 地址</button>
                </div>
              )}
            </div>
            <div className="hero-art" aria-hidden="true">
              <div className="hero-ring ring-one" />
              <div className="hero-ring ring-two" />
              <div className="hero-core"><BrandMark /></div>
              <div className="hero-orbit orbit-one" />
              <div className="hero-orbit orbit-two" />
              <div className="hero-star star-one" />
              <div className="hero-star star-two" />
            </div>
            <div className="hero-foot"><span>NON-CUSTODIAL WALLET</span><span>LOCAL-FIRST SECURITY</span><span>7 MAINNET TARGETS</span></div>
          </section>

          <div className="quick-grid">
            <QuickAction glyph="↗" label="发送" disabled />
            <QuickAction glyph="↓" label="接收" disabled />
            <QuickAction glyph="⌘" label="DApp" disabled />
            <QuickAction glyph="•••" label="更多" onClick={() => setTab("settings")} />
          </div>

          <section className="panel network-panel">
            <div className="panel-heading">
              <div><div className="section-kicker">MULTI-CHAIN / MAINNET</div><h2>多链资产网络</h2></div>
              <span className="panel-link">7 条主网目标 <span>→</span></span>
            </div>
            <div className="chain-list">
              {CHAINS.map((chain) => (
                <div className="chain-row" key={chain.symbol}>
                  <div className={"chain-icon " + chain.color}>{chain.symbol.slice(0, 1)}</div>
                  <div className="chain-main"><strong>{chain.name}</strong><span>{chain.network}</span></div>
                  <div className="chain-state"><span>{chain.note}</span><i>验证中</i></div>
                  <b className="chain-arrow">›</b>
                </div>
              ))}
            </div>
          </section>
        </div>

        <aside className="side-column">
          <section className="panel wallet-state-panel">
            <div className="panel-heading"><div><div className="section-kicker">ACCOUNT</div><h2>钱包状态</h2></div><span className={"state-dot " + (walletReady ? "ready" : "")} /></div>
            {walletReady ? (
              <>
                <div className="wallet-identity"><div className="identity-icon">N</div><div><strong>NOVA Account 01</strong><span>本地钱包已解锁</span></div></div>
                <div className="address-preview"><span>ETHEREUM ADDRESS</span><code>{address}</code><button onClick={copyAddress}>复制地址</button></div>
                <button className="ghost-button full-button" onClick={lockWallet}>锁定钱包</button>
              </>
            ) : (
              <>
                <div className="empty-wallet-art"><div className="lock-orb"><span>✦</span></div></div>
                <strong className="empty-title">你的资产，由你掌控</strong>
                <p className="panel-copy">创建或导入本地钱包，先完成助记词备份和恢复验证。</p>
                <button className="primary-button full-button" onClick={beginNewWallet}>创建钱包</button>
                <button className="ghost-button full-button" onClick={beginImport}>导入恢复助记词</button>
              </>
            )}
          </section>

          <section className="shield-panel">
            <div className="shield-top"><div className="shield-emblem">✓</div><div><div className="section-kicker">NOVA SHIELD</div><h2>风险防护</h2></div></div>
            <div className="shield-status"><span className="state-dot pending" /> 签名边界接入待完成</div>
            <p>当前可用的本地风险解析能力，尚未连接所有链的真实签名与广播路径。未核验项目不会被标记为安全。</p>
            <div className="shield-features">
              <div><span>◇</span><strong>代币识别</strong><small>链 + 合约地址</small></div>
              <div><span>⌑</span><strong>授权检查</strong><small>Allowance / Delegate</small></div>
              <div><span>⚡</span><strong>交易防火墙</strong><small>签名前解析待接入</small></div>
            </div>
            <button className="shield-link" onClick={() => setTab("shield")}>打开安全中心 <span>→</span></button>
          </section>

          <section className="panel assurance-panel">
            <div className="section-kicker">PRIVATE BY DESIGN</div>
            <h3>密钥只留在本机</h3>
            <p className="panel-copy">NOVA 不会把完整助记词或私钥上传到服务器。下一步将完成平台安全存储、恢复校验和本地签名链路。</p>
            <div className="assurance-bar"><span /></div>
            <small>LOCAL KEY CUSTODY · IN PROGRESS</small>
          </section>
        </aside>
      </div>
    );
  }

  function renderAssets() {
    return (
      <section className="panel page-panel">
        <div className="section-kicker">ASSET OVERVIEW / MAINNET ONLY</div>
        <h1>多链资产</h1>
        <p className="lead">V1 目标为七条真实主网。当前只有 EVM 本地账户创建/导入流程；其他链尚未完成 NOVA 原生交易验收。</p>
        <div className="asset-warning">开发预览尚未开放真钱收款、转账、签名或广播。请勿向预览地址存入真实资产。</div>
        {walletReady && <div className="address-preview large"><span>ETHEREUM ACCOUNT 01</span><code>{address}</code><button onClick={copyAddress}>复制地址</button></div>}
        <div className="chain-list spacious">
          {CHAINS.map((chain) => <div className="chain-row" key={chain.symbol}><div className={"chain-icon " + chain.color}>{chain.symbol.slice(0, 1)}</div><div className="chain-main"><strong>{chain.name}</strong><span>{chain.network}</span></div><div className="chain-state"><span>{chain.note}</span><i>尚未开放转账</i></div></div>)}
        </div>
      </section>
    );
  }

  function renderShield() {
    const categories = [
      { title: "网站与 DApp", detail: "URL、域名、DApp 来源与 WalletConnect 请求", state: "尚未接入实时监测" },
      { title: "链与 RPC", detail: "链 ID、RPC 来源、响应异常与检查时间", state: "尚未接入实时监测" },
      { title: "Token 与合约", detail: "按链 + 合约地址核验身份与证据来源", state: "规则待接入原生钱包" },
      { title: "交易与签名", detail: "交易意图、授权范围、接收方与费用", state: "签名前检查待接入" }
    ];
    return (
      <section className="shield-page shield-dashboard">
        <section className="shield-page-hero shield-hero-gold">
          <div className="shield-emblem large">⬡</div>
          <div className="section-kicker">NOVA SHIELD / INDEPENDENT SECURITY LAYER</div>
          <h1>安全防护中心</h1>
          <p>去中心化的本地钱包安全辅助与风险拦截系统。Shield 在用户设备侧协助识别风险，不托管资产、不接管钱包，也不把用户的密钥交给中心化平台。</p>
          <div className="shield-decentralized-note">
            <div className="shield-local-badge"><span>⌂</span><strong>LOCAL-FIRST · USER-CONTROLLED</strong></div>
            <div className="shield-trust-points">
              <div><strong>本地优先</strong><small>检查与事件记录优先在本设备处理；联网风险情报仅使用必要的公开信息。</small></div>
              <div><strong>密钥不上传</strong><small>助记词、私钥与钱包解密密码不发送给 NOVA 安全服务。</small></div>
              <div><strong>决定权在你</strong><small>Shield 提供风险说明与辅助拦截；资产和交易的最终控制权属于用户。</small></div>
            </div>
          </div>
          <span className="advisory-state">LIMITED · 实时监测尚未接通</span>
        </section>

        <div className="shield-summary-grid">
          <article className="panel shield-summary-card"><span>监测状态</span><strong className="status-limited">有限 / 尚未接入</strong><small>不代表当前设备受到实时保护</small></article>
          <article className="panel shield-summary-card"><span>安全评估记录</span><strong>暂无已验证记录</strong><small>仅在实际执行检查后生成</small></article>
          <article className="panel shield-summary-card"><span>风险提示记录</span><strong>暂无已验证记录</strong><small>不以模拟事件填充记录</small></article>
          <article className="panel shield-summary-card"><span>风险拦截记录</span><strong>暂无已验证记录</strong><small>不会把用户取消误记为自动拦截</small></article>
        </div>

        <section className="panel shield-record-panel">
          <div className="shield-section-heading"><div><div className="section-kicker">ASSESSMENT COVERAGE</div><h2>安全检查范围</h2></div><span className="module-state">逐项接入中</span></div>
          <div className="shield-coverage-list">
            {categories.map((item) => <div className="shield-coverage-row" key={item.title}><div><strong>{item.title}</strong><small>{item.detail}</small></div><span>{item.state}</span></div>)}
          </div>
        </section>

        <section className="panel shield-record-panel">
          <div className="shield-section-heading"><div><div className="section-kicker">SECURITY HISTORY</div><h2>安全评估记录</h2></div><span className="module-state">本机记录 · 待接入</span></div>
          <div className="shield-empty-state"><span>◇</span><strong>暂无已验证的安全评估</strong><p>当 NOVA 实际检查网址、DApp、网络、合约或交易后，这里会显示检查对象、时间、证据来源、风险等级及检查结论。</p></div>
        </section>

        <section className="panel shield-record-panel">
          <div className="shield-section-heading"><div><div className="section-kicker">WARNINGS & INTERCEPTIONS</div><h2>风险提示与拦截记录</h2></div><span className="module-state">本机记录 · 待接入</span></div>
          <div className="shield-event-legend"><span className="legend-warning">风险提示</span><span className="legend-denied">实际拒绝 / 拦截</span><span className="legend-user">用户主动取消</span></div>
          <div className="shield-empty-state"><span>⌑</span><strong>暂无已验证的风险事件</strong><p>未来会分别记录提示、用户拒绝、NOVA 自动拒绝和广播前阻止。只有请求确实被 NOVA 拒绝，才会记为拦截。</p></div>
        </section>
        <div className="advisory-note">Shield 不读取助记词或私钥，不替代钱包协议校验，也不会因风险评分静默取消用户授权的收款、付款、签名或广播。未知合约与证据不足的来源默认显示 R1 普通提醒，而不是“安全”。</div>
      </section>
    );
  }

  function renderSettings() {
    return (
      <section className="panel page-panel settings-panel">
        <div className="section-kicker">PREFERENCES / LOCAL SECURITY</div>
        <h1>设置</h1>
        <div className="settings-profile"><div className="identity-icon">N</div><div><strong>{walletReady ? "NOVA Account 01" : "NOVA Wallet"}</strong><span>{walletReady ? "本地钱包已解锁" : "尚未创建钱包"}</span></div></div>
        {walletReady && <div className="address-preview large"><span>WALLET ADDRESS</span><code>{address}</code><button onClick={copyAddress}>复制地址</button></div>}
        <div className="settings-row"><span>密钥存储</span><strong>本地加密 · 正在验证</strong></div>
        <div className="settings-row"><span>默认网络</span><strong>真实主网 · V1 七链目标</strong></div>
        <div className="settings-row"><span>风险提示策略</span><strong>未知合约默认 R1</strong></div>
        <div className="settings-row"><span>版本</span><strong>NOVA Wallet V1 Preview</strong></div>
        {walletReady ? <button className="ghost-button full-button" onClick={lockWallet}>锁定钱包</button> : <button className="primary-button full-button" onClick={beginNewWallet}>创建本地钱包</button>}
      </section>
    );
  }

  return (
    <main className="app-frame">
      <aside className="sidebar">
        <div className="sidebar-brand"><BrandMark /><span>NOVA</span></div>
        <div className="sidebar-caption">WALLET ECOSYSTEM</div>
        <nav className="side-nav" aria-label="主导航">
          <button className={tab === "overview" ? "active" : ""} onClick={() => { setTab("overview"); if (flowScreen) setScreen(walletReady ? "wallet" : "welcome"); }}><span>⌂</span> 首页</button>
          <button className={tab === "assets" ? "active" : ""} onClick={() => { setTab("assets"); if (flowScreen) setScreen(walletReady ? "wallet" : "welcome"); }}><span>◈</span> 资产</button>
          <button className={tab === "shield" ? "active" : ""} onClick={() => { setTab("shield"); if (flowScreen) setScreen(walletReady ? "wallet" : "welcome"); }}><span>⬡</span> Shield</button>
          <button className={tab === "settings" ? "active" : ""} onClick={() => { setTab("settings"); if (flowScreen) setScreen(walletReady ? "wallet" : "welcome"); }}><span>⚙</span> 设置</button>
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-security"><span className="state-dot pending" /><div><strong>预览环境</strong><small>请勿存入真钱</small></div></div>
          <div className="sidebar-version">NOVA WALLET · V1</div>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div className="mobile-brand"><BrandMark /><strong>NOVA</strong></div>
          <div className="breadcrumb">NOVA <span>/</span> {tab === "overview" ? "首页" : tab === "assets" ? "资产" : tab === "shield" ? "安全防护" : "设置"}</div>
          <div className="topbar-right"><span className="mainnet-pill"><i /> MAINNET TARGETS</span><span className="preview-pill">V1 DEVELOPMENT PREVIEW</span></div>
        </header>

        <section className="workspace">
          {screen === "loading" && <section className="flow-card"><div className="loading-orb" /><p>正在检查本地钱包存储…</p></section>}
          {flowScreen && <div className="flow-wrap">{renderFlow()}{error && <div className="message-error" role="alert">{error}</div>}{notice && <div className="message-success" role="status">{notice}</div>}</div>}
          {!flowScreen && screen !== "loading" && (
            walletReady ? (
              <WalletWorkspace address={address} onLock={lockWallet} />
            ) : (
            <>
              <div className="workspace-heading">
                <div><div className="section-kicker">WELCOME TO YOUR WEB3</div><h1>{tab === "overview" ? "欢迎来到 NOVA" : tab === "assets" ? "资产总览" : tab === "shield" ? "NOVA Shield" : "账户设置"}</h1><p>{tab === "overview" ? "开启由你掌控的 Web3 新体验。" : tab === "assets" ? "查看七链主网目标及当前真实接入状态。" : tab === "shield" ? "风险识别、授权检查与交易提示。" : "管理本地钱包与安全偏好。"}</p></div>
                <div className="account-chip"><span className={"state-dot " + (walletReady ? "ready" : "")} /><span>{walletReady ? "钱包已解锁" : "未连接钱包"}</span></div>
              </div>
              {tab === "overview" ? renderOverview() : tab === "assets" ? renderAssets() : tab === "shield" ? renderShield() : renderSettings()}
              {notice && <div className="message-success" role="status">{notice}</div>}
              {error && <div className="message-error" role="alert">{error}</div>}
            </>
            )
          )}
        </section>
        <nav className="mobile-nav" aria-label="移动导航">
          <button className={tab === "overview" ? "active" : ""} onClick={() => setTab("overview")}><span>⌂</span>首页</button>
          <button className={tab === "assets" ? "active" : ""} onClick={() => setTab("assets")}><span>◈</span>资产</button>
          <button className={tab === "shield" ? "active" : ""} onClick={() => setTab("shield")}><span>⬡</span>Shield</button>
          <button className={tab === "settings" ? "active" : ""} onClick={() => setTab("settings")}><span>⚙</span>我的</button>
        </nav>
      </div>
    </main>
  );
}
