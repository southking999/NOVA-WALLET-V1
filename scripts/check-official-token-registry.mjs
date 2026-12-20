const SOURCE_URL = "https://tether.to/en/supported-protocols/";
const REQUIRED_ADDRESSES = [
  ["Ethereum USDt", "0xdac17f958d2ee523a2206206994597c13d831ec7"],
  ["TRON USDt", "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t"],
  ["Solana USDt", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"]
];

async function main() {
  const response = await fetch(SOURCE_URL, {
    headers: { "user-agent": "NOVA-Official-Token-Registry-Monitor/1.0", accept: "text/html" },
    signal: AbortSignal.timeout(20_000)
  });
  if (!response.ok) throw new Error(`Official issuer page returned HTTP ${response.status}`);
  const html = await response.text();
  const missing = REQUIRED_ADDRESSES.filter(([, address]) =>
    !html.toLowerCase().includes(address.toLowerCase())
  );

  console.log(`Checked official issuer source: ${SOURCE_URL}`);
  console.log(`Checked at: ${new Date().toISOString()}`);
  for (const [label, address] of REQUIRED_ADDRESSES) {
    console.log(`${html.toLowerCase().includes(address.toLowerCase()) ? "PRESENT" : "MISSING"}  ${label}: ${address}`);
  }

  if (missing.length) {
    console.error("Official source no longer contains one or more addresses in the curated registry.");
    console.error("Stop automatic trust decisions for affected entries and manually review the issuer's current migration / deprecation notice.");
    process.exitCode = 1;
  } else {
    console.log("All curated USDT identities are still present on the issuer's source page.");
  }
}

main().catch((error) => {
  console.error("Official token registry source check failed:", error);
  process.exitCode = 1;
});
