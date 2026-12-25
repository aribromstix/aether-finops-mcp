const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
let ts;
try { ts = require("typescript"); } catch { ts = require(path.join(process.env.HOME, "Desktop/aether-arbitrage-node/node_modules/typescript")); }

function analyzeFiles(fileEntries) {
  let totalWasteMo = 0;
  let secretsFound = 0;
  const findings = [];
  const llmWrappers = new Set();
  const fnDefs = new Map();
  const parsedTs = [];

  for (const item of fileEntries) {
    if (/\.(ts|tsx|js|mjs)$/.test(item.rel)) {
      const sf = ts.createSourceFile(item.rel, item.code, ts.ScriptTarget.Latest, true);
      parsedTs.push({ ...item, sf });
      const scanDefs = (node) => {
        if (ts.isFunctionDeclaration(node) && node.name) {
          const fn = node.name.text;
          fnDefs.set(fn, { rel: item.rel, node, sf });
          if (/\b(completions\.create|messages\.create|generateText)\b/.test(node.getText(sf))) llmWrappers.add(fn);
        }
        ts.forEachChild(node, scanDefs);
      };
      scanDefs(sf);
    }
  }

  for (const item of fileEntries) {
    const { rel, code } = item;
    const secretMatches = code.match(/["'](sk-(?:proj-|ant-api03-|ant-)?[a-zA-Z0-9_-]{20,})["']/g);
    if (secretMatches && secretMatches.length > 0) {
      findings.push({ file: rel, line: 1, rule: "CRITICAL_SECRET_EXPOSURE", waste: 0, fix: "Replace hardcoded key with process.env / os.environ" });
      secretsFound += secretMatches.length;
    }

    if (rel.endsWith(".py")) {
      if (/\bfor\b[\s\S]{0,240}\b(completions\.create|messages\.create)\b/.test(code)) {
        findings.push({ file: rel, line: 1, rule: "PY_SEQUENTIAL_LLM_LOOP", waste: 640, fix: "Batch via ThreadPoolExecutor(max_workers=10)" });
        totalWasteMo += 640;
      }
      if (/model\s*=\s*["']gpt-4["']/.test(code)) {
        findings.push({ file: rel, line: 1, rule: "PY_LEGACY_MODEL_GPT4", waste: 480, fix: "Upgrade model='gpt-4' to 'gpt-4o-mini'" });
        totalWasteMo += 480;
      }
      if (/["']role["']\s*:\s*["']system["']/.test(code) && !/cache_control|ephemeral/.test(code) && code.length > 3800) {
        findings.push({ file: rel, line: 1, rule: "PY_UNCACHED_PROMPT_GE_1024T", waste: 410, fix: "Add cache_control={'type': 'ephemeral'}" });
        totalWasteMo += 410;
      }
    } else if (rel.endsWith(".go")) {
      if (/\bfor\b[\s\S]{0,280}(CreateChatCompletion|NewMessage)/.test(code)) {
        findings.push({ file: rel, line: 1, rule: "GO_SEQUENTIAL_LLM_LOOP", waste: 780, fix: "Use bounded errgroup.SetLimit(10) concurrency" });
        totalWasteMo += 780;
      }
    } else if (rel.endsWith(".rs")) {
      if (/\b(for|while|loop)\b[\s\S]{0,280}\.(chat|completions|create)\s*\(/.test(code)) {
        findings.push({ file: rel, line: 1, rule: "RUST_SEQUENTIAL_LLM_LOOP", waste: 820, fix: "Use futures::stream::iter().buffer_unordered(10)" });
        totalWasteMo += 820;
      }
    } else if (/\.(yaml|yml)$/.test(rel) || path.basename(rel) === "mcp.json") {
      if (/(allow_delegation:\s*true|autonomous:\s*true)/.test(code) && !/(max_iter|max_rpm|maxSteps|budget_usd)/.test(code)) {
        findings.push({ file: rel, line: 1, rule: "AGENT_YAML_UNBOUNDED_AUTONOMY", waste: 1800, fix: "Enforce max_iter: 10 and budget_usd cap" });
        totalWasteMo += 1800;
      }
    }
  }

  for (const item of parsedTs) {
    const { rel, sf } = item;
    const constSizes = new Map();
    const taintedVars = new Set();

    const visit = (node, currentFn = null, inLoop = false, inUnbounded = false) => {
      if (ts.isRegularExpressionLiteral(node) || ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return;
      let fnCtx = currentFn;
      if (ts.isFunctionDeclaration(node) && node.name) fnCtx = node.name.text;

      if (ts.isVariableDeclaration(node) && node.initializer && ts.isIdentifier(node.name)) {
        const initTxt = node.initializer.getText(sf);
        constSizes.set(node.name.text, initTxt.length);
        if (/req\.(body|query|params)/.test(initTxt)) taintedVars.add(node.name.text);
      }

      const isLoop = ts.isForStatement(node) || ts.isForOfStatement(node) || ts.isForInStatement(node) || ts.isWhileStatement(node);
      let nextUnbounded = inUnbounded;
      if (ts.isCallExpression(node) && node.expression.getText(sf) === "Promise.all") {
        const arg = node.arguments[0] ? node.arguments[0].getText(sf) : "";
        if (/\.map\s*\(/.test(arg) && !/(pLimit|limit|semaphore|chunk|batch)/i.test(arg)) nextUnbounded = true;
      }

      if (ts.isCallExpression(node)) {
        const callee = node.expression.getText(sf);
        const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;

        if ((inLoop || isLoop) && /(completions\.create|messages\.create|generateText)$/.test(callee)) {
          findings.push({ file: rel, line, rule: "TS_SEQUENTIAL_LLM_LOOP", waste: 540, fix: "Replace loop with pLimit(10) bounded concurrency" });
          totalWasteMo += 540;
        } else if ((inLoop || isLoop) && llmWrappers.has(callee)) {
          findings.push({ file: rel, line, rule: "CROSS_FILE_HIDDEN_LLM_LOOP", waste: 1240, fix: `Batch calls to wrapper '${callee}()' with pLimit(10)` });
          totalWasteMo += 1240;
        }

        if (nextUnbounded && /(completions\.create|messages\.create|generateText)$/.test(callee)) {
          findings.push({ file: rel, line, rule: "TS_UNBOUNDED_CONCURRENCY_429", waste: 480, fix: "Wrap Promise.all callback in pLimit(10)" });
          totalWasteMo += 480;
        }

        if (llmWrappers.has(callee) && node.arguments.length >= 2) {
          const sysArgText = node.arguments[1].getText(sf);
          for (const tv of taintedVars) {
            if (new RegExp("\\b" + tv + "\\b").test(sysArgText)) {
              findings.push({ file: rel, line, rule: "OWASP_LLM01_SYSTEM_PROMPT_TAINT", waste: 0, fix: "Move untrusted input to user role; keep system prompt static" });
            }
          }
        }

        if (fnCtx && callee === fnCtx) {
          const rec = fnDefs.get(fnCtx);
          const fnBody = rec ? rec.node.getText(rec.sf) : "";
          const invokesLlm = /(completions\.create|messages\.create|generateText)/.test(fnBody) ||
            [...llmWrappers].some(w => new RegExp("\\b" + w + "\\s*\\(").test(fnBody));
          if (invokesLlm && !/(maxDepth|maxSteps|depth\s*>=|retries\s*>)/.test(fnBody)) {
            findings.push({ file: rel, line, rule: "UNBOUNDED_AGENT_RECURSION_BOMB", waste: 2500, fix: "Add explicit maxSteps <= 10 circuit breaker" });
            totalWasteMo += 2500;
          }
        }
      }

      if (ts.isObjectLiteralExpression(node)) {
        let isSys = false, chars = 0, cached = false, isLegacyGpt4 = false;
        for (const p of node.properties) {
          if (ts.isPropertyAssignment(p)) {
            const k = p.name.getText(sf).replace(/['"]/g, "");
            const v = p.initializer.getText(sf);
            if (k === "role" && /system/.test(v)) isSys = true;
            if (k === "cache_control" || /ephemeral/.test(v)) cached = true;
            if (k === "content") chars = constSizes.get(v) || v.length;
            if (k === "model" && /^["']gpt-4["']$/.test(v.trim())) isLegacyGpt4 = true;
          }
        }
        const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
        if (isLegacyGpt4) {
          findings.push({ file: rel, line, rule: "TS_LEGACY_MODEL_GPT4", waste: 620, fix: "Migrate 'gpt-4' to 'gpt-4o-mini'" });
          totalWasteMo += 620;
        }
        if (isSys && !cached && Math.round(chars / 3.8) >= 1024) {
          findings.push({ file: rel, line, rule: "TS_UNCACHED_PROMPT_GE_1024T", waste: 390, fix: "Enable ephemeral prompt caching" });
          totalWasteMo += 390;
        }
      }
      ts.forEachChild(node, (c) => visit(c, fnCtx, inLoop || isLoop, nextUnbounded));
    };
    visit(sf, null, false, false);
  }

  const attestationSha256 = crypto.createHash("sha256").update(`${fileEntries.length}:${findings.length}:${totalWasteMo}`).digest("hex").slice(0, 24);
  return { filesScanned: fileEntries.length, secretsFound, totalWasteMo, findings, attestationSha256 };
}

module.exports = { analyzeFiles };
