import {
  createEvmWallet,
  deriveEvmAddress,
  importEvmWallet,
  loadEncryptedVault,
  saveEncryptedVault,
  unlockEvmWallet,
  type EncryptedSecret
} from "@nova/wallet-core";
import "./style.css";

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("POPUP_ROOT_NOT_FOUND");

let pendingPhrase = "";
let pendingVault: EncryptedSecret | null = null;
let positions: number[] = [];

function shell(content: string): void {
  app!.innerHTML = `<header><div class="brand">NOVA<span>●</span></div><div class="tag">WALLET V1 PREVIEW</div></header>${content}<div id="error" class="error" hidden></div><footer class="foot"><span>NOVA WALLET</span><span>LOCAL-FIRST SECURITY</span></footer>`;
}

function showError(message: string): void {
  const box = document.querySelector<HTMLElement>("#error");
  if (box) {
    box.textContent = message;
    box.hidden = false;
  }
}

function randomPositions(count: number): number[] {
  const chosen = new Set<number>();
  const random = new Uint32Array(1);
  while (chosen.size < 3) {
    crypto.getRandomValues(random);
    chosen.add(random[0]! % count);
  }
  return [...chosen].sort((a, b) => a - b);
}

function welcome(): void {
  shell(`<section><h1>Your keys.<br><em>Your control.</em></h1><p>Create a NOVA wallet or import an existing recovery phrase. Encrypted wallet data stays in this extension.</p><button class="primary" id="create">Create wallet</button><button class="secondary" id="import">Import recovery phrase</button><div class="note"><strong>Never share your recovery phrase.</strong> NOVA support will never ask for it.</div></section>`);
  document.querySelector("#create")?.addEventListener("click", createForm);
  document.querySelector("#import")?.addEventListener("click", importForm);
}

function createForm(): void {
  shell(`<section><h2>Create wallet</h2><p>Set a password of at least 12 characters. It encrypts the recovery phrase locally.</p><form id="create-form"><label for="password">WALLET PASSWORD</label><input id="password" type="password" autocomplete="new-password" minlength="12" required /><label for="confirm">CONFIRM PASSWORD</label><input id="confirm" type="password" autocomplete="new-password" minlength="12" required /><button class="primary" type="submit">Generate recovery phrase</button></form><button class="link" id="back">← Back</button></section>`);
  document.querySelector("#back")?.addEventListener("click", welcome);
  document.querySelector<HTMLFormElement>("#create-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const password = (document.querySelector<HTMLInputElement>("#password")?.value ?? "");
    const confirm = (document.querySelector<HTMLInputElement>("#confirm")?.value ?? "");
    if (password.length < 12 || password !== confirm) return showError("Use a 12+ character password and confirm it correctly.");
    try {
      const created = await createEvmWallet(password);
      pendingPhrase = created.recoveryPhrase;
      pendingVault = created.encryptedSecret;
      positions = randomPositions(pendingPhrase.split(" ").length);
      backup();
    } catch {
      showError("Wallet creation failed. Check browser cryptography support and try again.");
    }
  });
}

function backup(): void {
  shell(`<section><h2>Back up your phrase</h2><p>Write these 12 words down in order and keep them offline. Anyone with this phrase can control your assets.</p><div id="words" class="words"></div><div class="note"><strong>Do not screenshot or share this phrase.</strong> Store it offline in a private place.</div><button class="primary" id="continue">I have written it down</button></section>`);
  const list = document.querySelector<HTMLElement>("#words")!;
  pendingPhrase.split(" ").forEach((word, index) => {
    const item = document.createElement("div");
    item.className = "word";
    const number = document.createElement("small");
    number.textContent = String(index + 1);
    const value = document.createElement("strong");
    value.textContent = word;
    item.append(number, value);
    list.append(item);
  });
  document.querySelector("#continue")?.addEventListener("click", verify);
}

function verify(): void {
  shell(`<section><h2>Verify backup</h2><p>Enter the requested words from your recovery phrase.</p><form id="verify-form"><div id="verify-fields"></div><button class="primary" type="submit">Verify and save</button></form></section>`);
  const fields = document.querySelector<HTMLElement>("#verify-fields")!;
  positions.forEach((position, index) => {
    const label = document.createElement("label");
    label.textContent = `WORD #${position + 1}`;
    const input = document.createElement("input");
    input.id = `word-${index}`;
    input.autocomplete = "off";
    input.required = true;
    label.append(input);
    fields.append(label);
  });
  document.querySelector<HTMLFormElement>("#verify-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const words = pendingPhrase.split(" ");
    const valid = positions.every((position, index) =>
      document.querySelector<HTMLInputElement>(`#word-${index}`)?.value.trim().toLowerCase() === words[position]
    );
    if (!valid) return showError("The words do not match. Check your written backup.");
    if (!pendingVault) return showError("Wallet setup expired. Start again.");
    try {
      await saveEncryptedVault(pendingVault);
      const address = deriveEvmAddress(pendingPhrase);
      pendingPhrase = "";
      pendingVault = null;
      wallet(address);
    } catch {
      showError("Could not save the encrypted vault locally.");
    }
  });
}

function importForm(): void {
  shell(`<section><h2>Import wallet</h2><p>Phrase processing and encryption happen locally in this extension.</p><form id="import-form"><label for="phrase">RECOVERY PHRASE</label><textarea id="phrase" rows="4" spellcheck="false" autocomplete="off" required></textarea><label for="password">NEW WALLET PASSWORD</label><input id="password" type="password" minlength="12" autocomplete="new-password" required /><button class="primary" type="submit">Encrypt and import</button></form><button class="link" id="back">← Back</button></section>`);
  document.querySelector("#back")?.addEventListener("click", welcome);
  document.querySelector<HTMLFormElement>("#import-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const phrase = document.querySelector<HTMLTextAreaElement>("#phrase")?.value ?? "";
    const password = document.querySelector<HTMLInputElement>("#password")?.value ?? "";
    if (password.length < 12) return showError("Use a password with at least 12 characters.");
    try {
      const imported = await importEvmWallet(phrase, password);
      await saveEncryptedVault(imported.encryptedSecret);
      wallet(imported.address);
    } catch {
      showError("Import failed. Check the recovery phrase and password.");
    }
  });
}

function wallet(address: string): void {
  shell(`
    <section class="wallet-dashboard">
      <div class="portfolio-card">
        <div class="portfolio-top">
          <span class="eyebrow">NOVA WALLET · MAINNET TARGETS</span>
          <span class="mainnet-badge"><i></i> V1 PREVIEW</span>
        </div>
        <span class="portfolio-label">总资产估值 (USD)</span>
        <strong class="portfolio-value">— — —</strong>
        <span class="portfolio-note">实时资产数据接入后显示 · 不展示模拟余额</span>
        <div class="portfolio-glow"></div>
      </div>

      <div class="quick-actions">
        <button class="quick-action" disabled><span>↗</span><small>发送</small></button>
        <button class="quick-action" disabled><span>↓</span><small>接收</small></button>
        <button class="quick-action" disabled><span>⌘</span><small>DApp</small></button>
        <button class="quick-action" id="copy-shortcut"><span>▣</span><small>复制地址</small></button>
      </div>

      <div class="section-heading"><strong>多链资产网络</strong><span>7 条主网目标</span></div>
      <div class="asset-list">
        <div class="asset-row"><b class="coin btc">₿</b><span><strong>Bitcoin</strong><small>BTC · 构建验证中</small></span><i>待接入</i></div>
        <div class="asset-row"><b class="coin eth">Ξ</b><span><strong>Ethereum</strong><small>ETH · 本地账户已创建</small></span><i class="available">地址就绪</i></div>
        <div class="asset-row"><b class="coin bnb">◆</b><span><strong>BNB Smart Chain</strong><small>BNB · Chain ID 56</small></span><i>待接入</i></div>
        <div class="asset-row"><b class="coin trx">T</b><span><strong>TRON</strong><small>TRX · 构建验证中</small></span><i>待接入</i></div>
        <div class="asset-row"><b class="coin xrp">X</b><span><strong>XRP Ledger</strong><small>XRP · 构建验证中</small></span><i>待接入</i></div>
        <div class="asset-row"><b class="coin sol">◎</b><span><strong>Solana</strong><small>SOL · 构建验证中</small></span><i>待接入</i></div>
        <div class="asset-row"><b class="coin xlm">✦</b><span><strong>Stellar</strong><small>XLM · 构建验证中</small></span><i>待接入</i></div>
      </div>

      <div class="shield-card">
        <div class="shield-icon">✓</div>
        <div class="shield-copy"><strong>NOVA Shield</strong><span>授权 / 代币风险提示</span><small>真实交易签名前的自动分析待接入</small></div>
        <span class="shield-state">ADVISORY</span>
      </div>

      <div class="account-card">
        <span class="eyebrow">LOCAL EVM ACCOUNT · 01</span>
        <code id="address"></code>
        <div class="account-actions">
          <button class="secondary" id="copy">复制地址</button>
          <button class="link" id="lock">锁定钱包</button>
        </div>
      </div>

      <div class="note"><strong>开发预览 · 请勿存入真钱。</strong> 当前只提供本地 EVM 账户与加密存储流程；余额、完整七链交易、签名、广播与 DApp 连接尚未通过验收。</div>
    </section>`);
  document.querySelector<HTMLElement>("#address")!.textContent = address;
  const copy = async () => {
    try { await navigator.clipboard.writeText(address); }
    catch { showError("当前浏览器无法访问剪贴板。"); }
  };
  document.querySelector("#copy")?.addEventListener("click", copy);
  document.querySelector("#copy-shortcut")?.addEventListener("click", copy);
  document.querySelector("#lock")?.addEventListener("click", unlockForm);
}

function unlockForm(): void {
  shell(`<section><h1>Welcome<br><em>back.</em></h1><p>Enter your wallet password to unlock this browser's encrypted vault.</p><form id="unlock-form"><label for="password">WALLET PASSWORD</label><input id="password" type="password" autocomplete="current-password" required /><button class="primary" type="submit">Unlock wallet</button></form><button class="link" id="restore">Restore with recovery phrase</button></section>`);
  document.querySelector("#restore")?.addEventListener("click", importForm);
  document.querySelector<HTMLFormElement>("#unlock-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const password = document.querySelector<HTMLInputElement>("#password")?.value ?? "";
    try {
      const vault = await loadEncryptedVault();
      if (!vault) return welcome();
      const unlocked = await unlockEvmWallet(vault, password);
      wallet(unlocked.address);
    } catch {
      showError("Unable to unlock. Check your password or restore from your recovery phrase.");
    }
  });
}

async function boot(): Promise<void> {
  try {
    const vault = await loadEncryptedVault();
    if (vault) unlockForm();
    else welcome();
  } catch {
    shell("<section><h2>Storage unavailable</h2><p>This browser could not open the local encrypted vault.</p></section>");
  }
}

void boot();
