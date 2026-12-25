#!/usr/bin/env node
const readline = require("readline");
const { analyzeFiles } = require("./core/aether-engine");

const STRIPE_39 = "https://buy.stripe.com/6oU4gz5RKdC13eN5WD1RC01";
const STRIPE_149 = "https://buy.stripe.com/6oU4gz5RKdC13eN5WD1RC01";
const STRIPE_299 = "https://buy.stripe.com/6oU4gz5RKdC13eN5WD1RC01";

const rl = readline.createInterface({ input: process.stdin, terminal: false });
rl.on("line", (line) => {
  if (!line.trim()) return;
  let req;
  try { req = JSON.parse(line); } catch { return; }
  const send = (result) => {
    if (req.id !== undefined) process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: req.id, result }) + "\n");
  };

  if (req.method === "initialize") {
    return send({ protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "aether-finops-mcp", version: "16.0.0-Apex" } });
  }
  if (req.method === "tools/list") {
    return send({
      tools: [{
        name: "aether_audit_polyglot_code",
        description: "Zero-Egress 6-language deterministic AST, Cross-File Call Graph & OWASP LLM01 auditor (TypeScript, JS, Python, Go, Rust, Agent YAML/MCP).",
        inputSchema: {
          type: "object",
          properties: {
            files: {
              type: "array",
              items: { type: "object", properties: { path: { type: "string" }, content: { type: "string" } }, required: ["path", "content"] }
            }
          },
          required: ["files"]
        }
      }]
    });
  }
  if (req.method === "tools/call" && req.params && req.params.name === "aether_audit_polyglot_code") {
    const entries = (req.params.arguments?.files || []).map(f => ({ rel: String(f.path || "code.ts"), code: String(f.content || "") }));
    const res = analyzeFiles(entries);
    return send({
      content: [{
        type: "text",
        text: JSON.stringify({
          ...res,
          zeroEgressBytesStored: 0,
          gainshareModel: "20% of verified token savings ($0 base fee)",
          unlockPlans: { singleRepoAutoPatchUsd39: STRIPE_39, cicdFirewallUsd149: STRIPE_149, runtimeProxyUsd299: STRIPE_299 }
        }, null, 2)
      }]
    });
  }
});
