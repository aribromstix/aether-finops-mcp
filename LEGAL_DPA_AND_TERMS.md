# AETHER FINOPS — GLOBAL DATA PROCESSING ADDENDUM (GDPR / HIPAA / CCPA) & TERMS

## 1. Global Privacy & Zero-Retention Architecture (GDPR Art. 28, HIPAA Safe Harbor, CCPA)
1. **Volatile RAM-Only Execution:** All source code, AST structures, and API payloads processed by AETHER CLI, MCP Server, and Runtime Edge Proxy reside exclusively in volatile memory (RAM) for the duration of the request (<100 ms) and are purged immediately upon response delivery.
2. **Zero Persistent Storage:** AETHER retains **0 bytes** of Customer source code, prompts, or model completions on disk, logs, or third-party storage.
3. **Reversible PII/PHI Tokenization:** Detected GDPR Personal Data (emails), HIPAA Protected Health Information (SSNs), PCI-DSS card numbers, and API credentials are tokenized in volatile RAM prior to upstream LLM transmission and restored solely in the response stream returned to Customer.

## 2. Warranty Disclaimer & Limitation of Liability
1. **Automated AST Remediation (`--apply`):** Local backups (`*.aether-bak`) and syntax checks are performed automatically. Customer is responsible for staging verification prior to production rollout.
2. **Liability Cap:** To the fullest extent permitted under international commercial law, AETHER's aggregate cumulative liability shall not exceed the fees actually paid by Customer in the twelve (12) months preceding the claim ($39, $149, or $299).

## 3. Usage-Based Gainshare Billing Addendum (20% Verified Token Savings)
1. **Performance-Aligned Metering:** Where Customer selects Gainshare Metering, Customer agrees to pay a fee equal to **twenty percent (20%)** of verified upstream LLM API spend saved via AETHER Edge Semantic Caching and Model Routing, as recorded in the HMAC-SHA256 signed Savings Ledger (`/v1/savings-statement`). If $0 is saved, $0 is billed.
