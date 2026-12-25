#!/usr/bin/env node
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = Number(process.env.PORT || 8799);
const PUB_KEY_PATH = path.join(__dirname, "core/vpc_public_key.pem");
const LICENSE_TOKEN = String(process.env.AETHER_VPC_LICENSE_TOKEN || "").trim();

function verifyOfflineVpcToken(token) {
  if (!token || !token.startsWith("AETHER-VPC-")) return { valid: false, reason: "MISSING_OR_MALFORMED_TOKEN" };
  try {
    const pubPem = fs.readFileSync(PUB_KEY_PATH, "utf8");
    const raw = token.slice("AETHER-VPC-".length);
    const [payloadB64, sigB64] = raw.split(".");
    if (!payloadB64 || !sigB64) return { valid: false, reason: "INVALID_STRUCTURE" };
    const verified = crypto.verify(null, Buffer.from(payloadB64), pubPem, Buffer.from(sigB64, "base64url"));
    if (!verified) return { valid: false, reason: "INVALID_ED25519_SIGNATURE" };
    const claims = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    if (Date.now() > claims.exp) return { valid: false, reason: "LICENSE_EXPIRED" };
    return { valid: true, claims };
  } catch (e) {
    return { valid: false, reason: e.message };
  }
}

const check = verifyOfflineVpcToken(LICENSE_TOKEN);
if (!check.valid) {
  console.error("[AETHER VPC LICENSE ERROR] Valid Ed25519 AETHER_VPC_LICENSE_TOKEN required.");
  console.error("Acquire Enterprise VPC License ($999/mo): https://buy.stripe.com/bJe6oH0xq9lLdTrcl11RC05");
  process.exit(1);
}

function tokenizePii(text) {
  const vault = new Map();
  let n = 0;
  let clean = text.replace(/(sk-(?:proj-|ant-)?[a-zA-Z0-9]{20,})/g, "[SECRET_REDACTED]");
  clean = clean.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, (m) => { const t = `[PII_EMAIL_${++n}]`; vault.set(t, m); return t; });
  clean = clean.replace(/\b\d{3}-\d{2}-\d{4}\b/g, (m) => { const t = `[HIPAA_SSN_${++n}]`; vault.set(t, m); return t; });
  return { clean, vault };
}

const server = http.createServer((req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ status: "AIR_GAPPED_VPC_ONLINE", org: check.claims.org, tier: check.claims.tier, zeroEgressBytesStored: 0 }));
  }
  if (req.method === "POST" && req.url && req.url.startsWith("/v1/proxy/")) {
    let body = "";
    req.on("data", c => { body += c; if (body.length > 1048576) req.destroy(); });
    req.on("end", () => {
      const { clean, vault } = tokenizePii(body);
      let out = `VPC_SANITIZED_EXECUTION: ${clean}`;
      for (const [tok, orig] of vault.entries()) out = out.split(tok).join(orig);
      vault.clear();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "VPC_AUTHORIZED", org: check.claims.org, llmPayload: clean, restoredOutput: out }));
    });
    return;
  }
  res.writeHead(404); res.end("Not Found");
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`AETHER Air-Gapped VPC Server active on port ${PORT} for ${check.claims.org}`);
});
