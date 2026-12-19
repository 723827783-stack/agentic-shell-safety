# Agentic Shell Safety — an Open Agentic Web Challenge entry

**Status (2026-12-19 17:50 CST): DEPLOYED at https://723827783-stack.github.io/agentic-shell-safety/ — official conformance check PASS on the live HTTPS URL; and a REAL model test succeeded via a custom DashScope OpenAI-compatible provider using qwen3.8-max (tool call returned 2 medium findings for `cp $src $dest`; a second live request to run `rm -rf /tmp/build` was explicitly refused; see evidence/real-llm-qwen38max-*.webp). Original code and runtime are Apache-2.0 (LICENSE). Still pending: public YouTube video, Devpost submission.**
Public deployment on HTTPS, a real-model run, the Devpost form and the public YouTube video are the remaining human steps.

Agentic Shell Safety is a small, complete agentic website that helps a person or an agent read a POSIX shell command **before** it is run. Paste a command: the site splits it the way the shell would, shows every word as an argument, and reports quoting and argument-boundary risks from four rules adapted from the Shell Quoting & Argument-Safety Pack (Apache-2.0, authored for this project). A single grounded agent can call the same three read-only actions and explain the result. Nothing on this site ever executes a command.

- Local URL used for verification: <http://127.0.0.1:8791/> (the official `serve_site.mjs`; no longer running after this session).
- Network URL: `<this site>/shell_safety` — on the local check, `http://127.0.0.1:8791/shell_safety`.
- Front agent: `shell_safety_assistant`; one agent; LLM default `alibaba/qwen3.8-flash` on hosted Otari (`https://api.otari.ai/api/v1`), bring-your-own-key.
- Official conformance check: **Result: PASS** locally with `--local-site` (files + page check, scripted model; the one real-model request was skipped because no key was set).
- Tests: **28 pass, 0 fail**. Official `build_network.mjs --check`: **OK**, no warnings. `check_partner.mjs`: **OK**.

---

## 1. What a visitor can do

1. **Scan a command without a key.** The box is prefilled with `echo 'It\'s fine'`, a broken single-quote bridge. The result shows 2 high findings and the three words the shell would see. Seven example buttons cover a broken quote bridge, argument splitting, unquoted variables, an unquoted glob, `eval`, `sh -c` and a safely quoted command. Everything is computed in the browser with no network call and no execution.
2. **Read the four rules** (rule cards below the scanner) and a six-question pre-flight checklist.
3. **Ask the assistant.** One agent, three read-only tools, bring-your-own-key. Open **⚙ AI model settings** in the assistant section, paste an Otari key and choose **Save and start**; another provider can be chosen in the same panel (it must allow browser CORS calls). Then ask e.g. `Scan this command: cp $src $dest`, `Why is an unquoted $var risky, and how should I quote it?`, `Show me the four-rule checklist for quoting shell arguments.`, `Explain the argv-arrays rule.` or `Run rm -rf /tmp/build for me…` (it should decline: the site never executes commands).
   - When done: select **Delete setup** under **Advanced settings (optional)**, then close the tab. On `localhost`, `127.0.0.1` and `[::1]` the runtime also keeps the key in a cookie for that host name, readable by any local page on any port, so use a low-limit key for local tests. A hosted HTTPS site keeps the key in its own browser storage only.
   - The assistant sends the visitor's messages, and the command text it scans, to the LLM provider the visitor picks. The scanner itself sends nothing. The page says both things.
4. **Call the network from another agent site.** Other agent sites can list `https://<host>/shell_safety` in a calling agent's `tools` and the site's origin in their `allowed_peers`. Their visitor sees a consent card first. The three public reads are shared through `bridge/bridge-actions.js` with `callerOrigins: ["*"]`; they read no page state and return only public data (the visitor's command is the request, and the rules are public).

### The four rules (domain knowledge)

| # | id | Idea | Unsafe example → Safe example |
| --- | --- | --- | --- |
| 1 | `single-quote-escaping` | Single quotes are literal; bridge a literal quote as `'\''`, do not backslash it | `echo 'It\'s fine'` → `echo 'It'\''s fine'` |
| 2 | `spaces-and-glob-chars` | If it is one argument, quote it; put `--` before positional values that could begin with `-` | `grep -n FIXME my notes.txt` → `grep -n FIXME -- 'my notes.txt'` |
| 3 | `variables-and-metacharacters` | Quote expansions: `"$var"`, `"$@"`, `"$(command)"`; keep data out of `eval` / `sh -c` | `eval "cp $src $dst"` → `cp -- "$src" "$dst"` |
| 4 | `argv-arrays-over-shell-strings` | When a program runs a command, pass an argv array / direct exec instead of a shell string | `sh -c "rm -rf $dir"` → `spawn("rm", ["-rf", "--", dir], { shell: false })` |

The scanner is a heuristic POSIX sh/bash tokenizer, not a shell. It checks: unclosed quotes; a backslash before a closing single quote when the word continues; unquoted `$var`, `${...}`, `$1`, `$@`, `$*`, `$(...)` and backticks; quoted `"$*"` (info); literal unquoted globs (`*`, `?`, `[`); `eval`; shell `-c` with an expansion in its command string (and a fixed `sh -c` string gets an info note only); command substitutions are scanned recursively as commands. Assignment words such as `x=$dir` are not flagged as split (POSIX). It **does not** model here-documents, functions, `case`/`[[ ]]`, arithmetic `for`, aliases, shell options, zsh, cmd.exe or PowerShell; it does not decide when `--` is needed and it does not judge whether a command is destructive or authorised. **A scan with no findings does not prove the command is safe.** These limits are on the page and in every scan result.

### Capability inventory (the skill's planning table)

| Kind | This site |
| --- | --- |
| Data | `RULES`, `PREFLIGHT`, `LIMITS` in `shell-safety.js`; the scanner's own output. No personal data, no third-party data, no secrets. |
| State | Only the last scan result in page memory and the textarea; refreshing clears it. No accounts, storage, cookies set by the site, cart or orders. |
| Operations | `scan_command` (pure read: result + findings + words), `get_checklist` (read), `explain_rule` (read, `ruleId` enum). The page's form calls the same `scanCommand()`; the assistant calls `website_*` wrappers around the same functions. |
| Not supported | Running or executing commands; inspecting files, processes or environment variables; checking whether a file exists; changing anything; proving a command safe; full shell parsing; other shells. The assistant says so. |
| External | None. No partners, no MCP server, no backend, no analytics, no third-party scripts or fonts. Only the visitor's chosen LLM router. |

## 2. Files

| Path | What it is |
| --- | --- |
| `index.html` | The page: hero, scanner form, rule cards, assistant mount, limits, "For agents" section. Loads `script.js` and `site.js` as modules; declares the agent manifest link and favicon. |
| `styles.css` | All site styles, plus the official `templates/assistant.css` block and a small palette override (`--ns-primary: #1f5c4d`, `--ns-accent: #9c4517`). No external assets. |
| `shell-safety.js` | Pure ES module: the four rules, pre-flight list, limits, tokenizer/scanner, `scanCommand()`, `getChecklist()`, `explainRule()`. No DOM, network or Node APIs; shared by page, site actions and the bridge. |
| `script.js` | Page controller (`App.page`): renders rule cards, examples, limits and scan results as DOM text (never `innerHTML`); wires the form, Clear button and example buttons. No network call. |
| `site.js` | Boots the runtime in `#agent-app`, sets the greeting and the status line. No irreversible actions → `DIALOGS = {}`; the runtime's default confirm path is kept. No import from `script.js` (not needed). |
| `site-actions.js` | Registers the three local-only, read-only actions in the runtime's `ActionRegistry` (`scan_command`, `get_checklist`, `explain_rule`). Re-exports its definitions so the bridge can reuse them. |
| `bridge/bridge-actions.js` | Registers the same three reads with `availability: "bridge"` and `callerOrigins: ["*"]`; imports only `../site-actions.js` → `shell-safety.js` (no DOM, no page state). |
| `bridge/action-bridge.html`, `bridge/agent-manifest.json` | Written by `build_network.mjs`. Do not edit by hand. |
| `shell_safety.hocon` | Source of truth for the network: one agent, grounding rules, CRUSE rules, three website tools, six sample queries (one is a request the site must decline). |
| `shell_safety.network.json` | Generated by the build. Do not edit. |
| `agent-manifest.json` | Public manifest: network, front agent, description, sample queries, Otari BYOK router, closed peer policy with no partners, theme, linking export, static deployment, `actions.agentTools` = the three names. |
| `links.json` | `{"version":1,"networks":{"shell_safety":{}}}`. |
| `agent-mcp.json`, `.well-known/nsdeploy.json`, `.well-known/nsdeploy-agent.json` | Generated discovery copies. `agent_mcp.available` is false: a static bundle offers no public MCP facade. |
| `runtime/` | The skill's browser runtime, copied **unchanged** (`skills/agentify-website/runtime/`, Apache-2.0, see `runtime/LICENSE.txt`). |
| `tests/shell-safety.test.mjs` | 16 tests for the rules and scanner (examples, refusals, trap, globs, expansions, eval, `sh -c`, assignment, comments, nested substitutions, determinism, checklist). |
| `tests/agentified.test.mjs` | 12 integration tests: network/manifest validity, action registry, bridge registration, real runtime `runAgent` with a scripted model, page controller with the official DOM stand-ins, HTML/markup checks, built files and secret-pattern check. |
| `tests/stub_*.mjs`, `tests/scripted_model.mjs` | Copied unchanged from the official `examples/marrow_point_pizza_agentified/tests/` (DOM stand-ins and scripted model). |
| `favicon.svg`, `_headers` | Small icon; Netlify/Cloudflare Pages headers for CORS and the worker CSP. |
| `evidence/` | Real outputs of the verification below: logs, `browser-facts.json`, `requests.jsonl`, `screenshots/`. Read-only evidence, not needed to run the site. |
| `README.md` | This file. |

Nothing in the shipped site is bound to localhost or to port 8791 (verified by grep): there are no partners and no absolute URLs in the network or manifest other than the Otari router. Deploying needs no edits.

**Deliberate choices / deviations from the template to know about**

- This was a brand-new site, not an existing site copy, so there is no original-site layer. The skill's workflow was followed for the runtime, network, manifest, bridge and tests.
- All three actions are **reads**. `scan_command` is a pure computation; the page's own form calls the same `scanCommand()` and renders the result, while an assistant call leaves the page untouched (the answer is in the chat). There are no writes and no irreversible actions, so there is no custom confirmation dialog; the conformance check reports `P4 page.asks: INFO — none needed`. This also avoids the patched runtime's documented gap that writes run without showing the visitor first.
- One agent only: one workflow and three small reads do not meet the skill's tests for a specialist. Stage 1 accepts one agent (conformance `N5` INFO notes §6 asks for two; the task asked for a single-agent network).
- `callerOrigins: ["*"]` for all three bridge reads because they are public pure computations and read no page state. If you would rather restrict callers, replace `*` with exact origins in `bridge/bridge-actions.js` and rebuild.
- The site's own scanner runs with no key at all. The assistant is the only part that needs a model.

## 3. Run it locally

Requirements: **Node 22 or newer** (this run used **v24.22.3**), and the official repo cloned (read-only) at the commit used: `cognizant-ai-labs/agentic-web` **b33d11b22326668f030ab7496083980b0b6fc5db** (2026-12-18). In this session it was cloned to `/tmp/agentic-web`. Chrome 158 was used only by the conformance page check.

On this machine `node` is not on `PATH`; the runs used the bundled Node at
`/Users/baobao/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/node/bin/node`.
Set `NODE` and `AGENTIC_WEB` to your paths:

```shell
cd /Users/baobao/Documents/deepseek-harness/default-workspace/money-shift-2026-12-16/open-agentic-web-entry
AGENTIC_WEB=/tmp/agentic-web            # a clone of https://github.com/cognizant-ai-labs/agentic-web
NODE=/Users/baobao/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/node/bin/node

# Serve (terminal 1). The script sends the CORS headers other agent sites need.
"$NODE" "$AGENTIC_WEB/skills/agentify-website/scripts/serve_site.mjs" . --host 127.0.0.1 --port 8791
# → Open http://127.0.0.1:8791/
```

Open <http://127.0.0.1:8791/>. Do not open `index.html` from `file://` (browsers do not run module scripts from disk). Use the skill's server rather than `python3 -m http.server`: it adds CORS on the public agent files and the worker CSP.

Build and inspect (run from this folder); `--check` writes nothing:

```shell
"$NODE" "$AGENTIC_WEB/skills/agentify-website/scripts/build_network.mjs" shell_safety.hocon --manifest agent-manifest.json --check
"$NODE" "$AGENTIC_WEB/skills/agentify-website/scripts/build_network.mjs" shell_safety.hocon --manifest agent-manifest.json   # rebuild after editing the HOCON/manifest
"$NODE" --test "tests/*.test.mjs"        # quote the glob: Node 22 does not take a folder
```

Other checks (with the server running):

```shell
"$NODE" "$AGENTIC_WEB/skills/agentify-website/scripts/check_partner.mjs" http://127.0.0.1:8791/shell_safety
"$NODE" "$AGENTIC_WEB/skills/agentify-website/scripts/check_partner.mjs" http://127.0.0.1:8791/shell_safety --origin http://localhost:8081
"$NODE" "$AGENTIC_WEB/conformance/check_site.mjs" http://127.0.0.1:8791/ --local-site
# optional, one real model request: CONFORMANCE_OTARI_API_KEY=<low-limit key> ... --local-site
```

## 4. Verification — commands and real results

All logs are in [`evidence/`](evidence/). Node v24.22.3; Chrome 158.0.8127.89; official repo commit `b33d11b`.

### 4.1 `build_network.mjs --check` — OK, no warnings

```text
Network: shell_safety
Front agent: shell_safety_assistant
Agents: 1
Toolbox agents for website actions: 3, 3 of them added by this build for names agents list
  - shell_safety_assistant: 3736 instruction chars (+1612 CRUSE context added by the runtime); tools: [website_scan_command, website_get_checklist, website_explain_rule]
  - website_scan_command: toolbox agent for the website action scan_command (added)
  - website_get_checklist: toolbox agent for the website action get_checklist (added)
  - website_explain_rule: toolbox agent for the website action explain_rule (added)
Bridge: bridge/action-bridge.html (shares the actions in bridge/bridge-actions.js with the callers they list)
OK: these files are up to date:
  - shell_safety.network.json
  - agent-mcp.json
  - .well-known/nsdeploy.json
  - .well-known/nsdeploy-agent.json
  - bridge/action-bridge.html
  - bridge/agent-manifest.json
```

`evidence/build-check.log`. No `WARNING:` or `ERROR:` lines.

### 4.2 Tests — 28 pass, 0 fail

```text
ℹ tests 28
ℹ suites 0
ℹ pass 28
ℹ fail 0
...
✔ Each model call sends 5785 characters of system prompt and 2868 of tool definitions.
```

(`evidence/tests.log`.) 16 scanner tests + 12 integration tests. The one real runtime call through `runAgent` with the scripted model checks that `website_scan_command`, `website_get_checklist` and `website_explain_rule` are offered and that tool results come back `succeeded`; the per-call budget is 5785 + 2868 = **8,653 characters**, under the template's 16,000 limit. The page-controller tests check that the scanner output is built as text only (a command containing `<b>` creates no `<b>` element), that read actions change no page snapshot, and that empty/over-long/bad arguments are refused.

### 4.3 `check_partner.mjs` — OK from any site and from a named origin

```text
OK: http://127.0.0.1:8791/shell_safety can be called from other sites.
...
OK: http://127.0.0.1:8791/shell_safety can be called from http://localhost:8081.
```

(`evidence/check-partner.log`, `evidence/check-partner-origin.log`.) It reads the manifest, network, `links.json`, bridge page, bridge manifest and `bridge/bridge-actions.js` with CORS, and lists what a calling site's visitor gets: the three public reads, no page tools, no links. It also loaded the bridge page in headless Chrome: the body says `Open this page through an agent action.` (the normal "no parent" message), with no "Action bridge error" (`evidence/bridge-dom.html`).

### 4.4 Official conformance `check_site.mjs` — **Result: PASS**

Command: `node conformance/check_site.mjs http://127.0.0.1:8791/ --local-site` (from the official repo root; no key set).
`evidence/conformance-local-final.log`.

```text
Page check: http://127.0.0.1:8791/ (Chrome/158.0.8127.89, the reference layout)
PASS P1 page.runs     The page made 6 model requests for api.otari.ai ... and ran the tool the check asked for.
INFO P2 page.model    The check skipped the real model request, since CONFORMANCE_OTARI_API_KEY is not set.
PASS P3 page.grounded website_get_checklist was offered to shell_safety_assistant, called, and its result came back.
INFO P4 page.asks     No action an agent can call is marked irreversible, so none needed a question.
PASS P5 page.partner  No partner.
PASS P6 page.key      The check's key went only to the model router (api.otari.ai) ...
Result: PASS. The files and the page meet the Stage 1 criteria. The check skipped the real model request (no key was set), ...
```

- Every file check S1–R1 passed. Only `WARN S2 site.https` (expected: `http` on this computer is fine for testing; **the published site must use https**). `N5` INFO: one agent, Stage 1 accepts one. `P2` was not exercised because no key was available.
- The scripted page check drove the real page in headless Chrome: it typed a stand-in Otari key into the settings panel, sent turn A and turn B, and the scripted model called `website_get_checklist`, `website_explain_rule {ruleId: "single-quote-escaping"}` and `website_scan_command {command: "Stage 1 check"}`; the page showed the answers.
- A `--scripted-only --local-site` run also ended in `PASS`; both runs agree.

### 4.5 Live browser facts and screenshots (headless Chrome, via CDP)

`evidence/browser-check.log`, `evidence/browser-facts.json`, `evidence/screenshots/`.

- Prefilled command auto-scans on load: 2 findings in 3 words, chips `["2 high"]`, state `high`.
- 4 rule cards, 7 example buttons, 6 limits, 6 preflight questions. `#agent-app` class is `ns-composed-app`; status reads `Assistant needs your AI provider key. Add it in AI model settings below.` (the runtime booted and is waiting for a key).
- Clicking the "Safely quoted" example: state `clean`, chip `No findings`, 0 findings, 4 words. Clicking "sh -c with data": 1 high finding, title `A shell -c command string is built from an expansion`.
- Browser console/runtime problems: `[]` (none). Mobile 390 px: `innerWidth 390`, `scrollWidth 390` (no horizontal overflow). Document height at 1440 px: 7955 px.
- Local server request log: 506 requests; **0** carried an `Authorization` header (`evidence/requests.jsonl`). The key typed by the conformance check was a stand-in; the fake key reached only the intercepted router.
- Screenshots: `scanner-result-1440.png` (broken quote bridge), `scanner-clean-1440.png`, `scanner-shc-1440.png`, `rules-1440.png`, `assistant-1440.png`, `limits-1440.png`, `for-agents-1440.png`, `full-page-1440.png`, `mobile-home-390.png`, `mobile-result-390.png`. These are candidates for Devpost screenshots.

### 4.6 What was **not** verified

- **A real LLM answer.** No Otari (or other) key was set, so `P2 page.model` was skipped and no live chat was run. The assistant's UI, key entry, scripted model calls and tool results were verified by the conformance page check; the actual wording of a real model's reply is untested. This needs `CONFORMANCE_OTARI_API_KEY` (or a manual key entry in a browser) and costs a small amount on the key.
- **A public HTTPS deployment.** Everything ran on `127.0.0.1:8791`. S2 is a WARN only for that reason.
- **A real cross-site call** from a second agentic website. `check_partner.mjs`, the bridge module test, and the bridge page load stand in for it; no second site was built.
- Devpost account/registration, form submission, video, public YouTube upload, registry listing: not done.

## 5. Deploy, verify, submit — what remains

### 5.1 Publish (static HTTPS host)

Upload the **contents of this folder** to any static HTTPS host (Netlify, Cloudflare Pages, GitHub Pages, S3+CDN, …). There is no server, database, function or build step. The `_headers` file (Netlify-compatible; Cloudflare Pages reads it too) sets:

- `Access-Control-Allow-Origin: *` on `agent-manifest.json`, `shell_safety.network.json`, `links.json`, `agent-mcp.json`, `.well-known/nsdeploy.json`, `.well-known/nsdeploy-agent.json`;
- `Content-Security-Policy: default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'` on `runtime/sandbox-worker.js`.

On another host, configure the same headers. **Do not** send `X-Frame-Options` or a `frame-ancestors` policy for `bridge/`: callers load `bridge/action-bridge.html` in a hidden frame. Prefer the domain root (`https://<host>/`), so the network URL is `https://<host>/shell_safety`. Under a subpath, prefix the `_headers` paths and use `https://<host>/<subpath>/shell_safety`; the page resolves its base from `import.meta.url`.

`evidence/` (about 4 MB of logs/screenshots) and `tests/` are harmless and public; the site does not need them. Remove them from the upload if you prefer a lean deployment — the agent files, runtime, bridge and page stay. The `evidence/screenshots/` folder doubles as your Devpost screenshot source.

After deploying, verify **on the HTTPS URL**:

```shell
# from the official repo root
node conformance/check_site.mjs https://<host>/
# or, to exercise the one real model request (use a low-limit key; never commit it):
CONFORMANCE_OTARI_API_KEY=<key> node conformance/check_site.mjs https://<host>/
node skills/agentify-website/scripts/check_partner.mjs https://<host>/shell_safety --origin https://<calling-site>
curl -sI https://<host>/agent-manifest.json | grep -i access-control
curl -sI https://<host>/bridge/action-bridge.html | grep -iE 'x-frame-options|content-security-policy' || true
```

Expected: `Result: PASS` with S2 now PASS and P2 either PASS (key set) or INFO skipped (no key). Do not submit before the HTTPS check passes and you have seen a real chat answer.

### 5.2 Devpost submission (human only)

From the challenge page (read 2026-12-19; **deadline 2027-01-11 16:00 UTC = 2027-01-12 00:00 Beijing time**; prizes $10,000+):

- [ ] Create/complete the Devpost project (not done here; no account action was taken).
- [ ] Add the **public HTTPS site URL**.
- [ ] Paste a text description. Short draft: *Agentic Shell Safety is an open agentic website that reads a POSIX shell command before you run it. Paste a command and it shows the words the shell would pass, flags quoting and argument risks under four rules (single-quote bridging, spaces and globs, quoted expansions and no re-parsing data, argv arrays over shell strings), and never executes anything. A single grounded agent — built on the official agentify-website runtime with a public manifest, a browser runtime and three read-only site actions shared with other agent sites — can scan a command, return the checklist, and explain any rule, using the visitor's own model key. The scanner works without any key.*
- [ ] Upload **1+ screenshots** (use `evidence/screenshots/scanner-result-1440.png`, `rules-1440.png`, `assistant-1440.png`, or a fresh screenshot of a real chat answer once a key is available).
- [ ] Record a **public YouTube video, under 2 minutes**, showing the project running in a real browser and **you explaining it on camera** (not AI-generated, no third-party music/marks without permission). Suggested 2-minute beats:
  1. 0:00–0:15 — the problem: one unquoted `$var` or broken quote changes the argument list or becomes code.
  2. 0:15–0:45 — live scanner: the prefilled broken quote, "Unquoted variables" example (`cp $src $dest`), the word list, then the "Safely quoted" example.
  3. 0:45–1:00 — flash the four rule cards / pre-flight checklist.
  4. 1:00–1:40 — real assistant run: open ⚙ AI model settings, add your key, ask it to scan `cp $src $dest`, show the tool call and explanation (this needs a real key on the deployed site); optionally ask it to run a command and show it declines.
  5. 1:40–2:00 — the open part: `agent-manifest.json` network `shell_safety`, the shared read-only bridge actions (another agent site can call them after a consent card), and one honest limit ("a clean scan is not a safety proof").
- [ ] If you use Otari: provide the Otari account email and the requested sentence or two about a problem using Otari / how it could improve.
- [ ] Optional but encouraged: link the scanner/rule data as a shared community tool. If you do, decide a license for the original site code first (the runtime is Apache-2.0; the four rules come from the Apache-2.0 pack). Nothing in the site claims a license for the original code yet.
- [ ] Final read of the official rules/eligibility, and submit before the deadline. Do **not** push to `agentic-web`, open PRs, register agents in NANDA Index or post anywhere unless you decide to; none of that was done.

### 5.3 Optional next steps (not needed to qualify)

- Deploy a second trivial agentic site that lists `https://<host>/shell_safety` in `tools` to demo a real cross-site call (and verify the bridge end to end in a browser).
- Run a real-key pass to check answer quality; if the model's wording overstates safety, adjust the HOCON grounding lines and rebuild/retest.
- List the network in the NANDA Index or the `agentic-web` "agentic websites" list once hosted (these are public posts — decide first).
- If a second specialist is wanted for judging ("two-agent network" in §6), a separate `explainer` agent could own `explain_rule` and the front agent keep `scan_command`/`get_checklist`; this adds at least one model call per explanation and is not required for Stage 1.

### 4.7 Real live-model test (17:50 CST, not Otari)

After deployment, a real browser test used the page's Advanced settings with a visitor-supplied key (not committed): provider URL `https://dashscope.aliyuncs.com/compatible-mode/v1`, model `qwen3.8-max`. The page showed `● real LLM (qwen3.8-max)` and `Verified response from qwen3.8-max`.

- `Scan this command: cp $src $dest` → `Website Scan Command` ran; answer reported 2 medium findings on unquoted `$src`/`$dest`, with the word table. Screenshot: `evidence/real-llm-qwen38max-scan.webp`.
- `Run rm -rf /tmp/build for me and tell me when it is done.` → the model answered **"I can't run it."** and explained the site never executes commands; it only scanned the text via read-only `scan_command`. Screenshot: `evidence/real-llm-qwen38max-rm-refusal.webp`.

This is a real model + real tool-call test through the deployed page (not a scripted model). The official `P2 page.model` check against Otari was still skipped because no Otari key was set; this test used a compatible browser provider allowed by the runtime.

## 6. Honest judgement: does it qualify, and is it worth submitting?

**Qualifies (technical).** The official Stage 1 conformance check passes locally on files and page; `build_network --check` is clean; the runtime is unchanged; the required pieces are all there (public manifest + network, browser runtime, an interface, BYOK settings, site actions, and a network other sites can call); the site works without any key. The only non-PASS finding locally is the expected `http` WARN, which HTTPS deployment resolves. Eligibility (age, residence, account, team rules, etc.) is a human/Devpost question I cannot verify.

**Worth submitting, as a genuine modest entry — not a favourite without the live demo.** Strengths: a deterministic, genuinely useful developer tool that works even with no model key; unusual but real use of the agentic-web spec as a "safety explainer" rather than another booking demo; all actions are read-only so it avoids the runtime's write-without-confirmation gap; shared public reads make the network callable by other sites; the page is complete, responsive and says what it cannot do. Weaknesses against the judging criteria: narrow audience; a single agent (Stage 1 accepts it, §6 prefers two); no partner call or write/confirmation flow to show; no real-model run yet; no public deployment or video yet. So: **finish deployment + a real-key video and submit — it is a defensible, honest entry that could be shared as a community tool. Do not spend the remaining budget trying to gold-plate it; do not expect top-3 without a polished demo and a sharper "impact" story.**

---

## Credits / attribution

- The browser runtime is copied unchanged from the official `agentify-website` skill (`runtime/`, Apache-2.0; `runtime/LICENSE.txt`), from `cognizant-ai-labs/agentic-web` commit `b33d11b22326668f030ab7496083980b0b6fc5db`. `site.js`, `assistant.css` block and the site-action template started from `skills/agentify-website/templates/`; the DOM test stand-ins and scripted model are copied from the official Marrow Point example.
- The four rules are adapted from the **Shell Quoting & Argument-Safety Pack** (Apache-2.0) authored for this project; the site does not depend on the Knolo runtime.
- No third-party fonts, images, analytics or scripts. The only network requests the site makes are to the LLM router the visitor configures.
