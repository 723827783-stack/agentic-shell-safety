// Page controller for Agentic Shell Safety.
//
// It renders the four rules and the scan result from the same pure module the site
// actions use (shell-safety.js). Nothing here executes a command or calls the network.
// Exported as App.page, so the page's form, its example buttons and any test call the
// same methods.

import { RULES, PREFLIGHT, LIMITS, scanCommand } from "./shell-safety.js";

/** Example commands, each chosen to exercise one behaviour of the scanner. */
export const EXAMPLES = [
  { label: "Quote trap", command: "echo 'It\\'s fine'" },
  { label: "Split arguments", command: "grep -n FIXME my notes.txt" },
  { label: "Unquoted variables", command: "cp $src $dest" },
  { label: "Unquoted glob", command: "rm -f *.tmp" },
  { label: "eval with data", command: "eval \"cd $dir\"" },
  { label: "sh -c with data", command: "sh -c \"rm -rf $build_dir/*\"" },
  { label: "Safely quoted", command: "cp -- \"$src\" \"$dest\"" },
];

const ROLE_LABELS = {
  command: "command",
  argument: "argument",
  assignment: "assignment",
  "redirection-target": "redirect target",
  word: "word",
};

const SEVERITY_ORDER = ["high", "medium", "low", "info"];

/**
 * Build one element. Only textContent is set, never HTML, so command text cannot inject
 * markup into the page.
 *
 * :param tag: The tag name.
 * :param className: The class attribute, or null.
 * :param text: Optional text content.
 * :return: The new element.
 */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) {
    node.setAttribute("class", className);
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

/**
 * The page's single stateful object. It keeps only the last scan result; the scanner
 * itself is pure.
 */
class Page {
  constructor() {
    this.started = false;
    this.lastResult = null;
  }

  /** Prepare the page. Safe to call once; later calls do nothing. */
  start() {
    if (this.started) {
      return;
    }
    this.started = true;
    this.renderRules();
    this.renderSamples();
    this.renderLimits();
    const form = document.getElementById("command-form");
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      this.scanFromInput();
    });
    const clear = document.getElementById("clear-button");
    clear.addEventListener("click", () => this.clear());
    const input = document.getElementById("command-input");
    if (input.value.trim() !== "") {
      this.scanFromInput();
    }
  }

  /** Read the textarea and scan its value. */
  scanFromInput() {
    const input = document.getElementById("command-input");
    return this.scan(input.value);
  }

  /**
   * Scan a command, show its result and return it.
   *
   * :param command: The text to scan.
   * :return: The scan result from shell-safety.js.
   */
  scan(command) {
    const result = scanCommand(command);
    this.lastResult = result;
    const input = document.getElementById("command-input");
    const error = document.getElementById("command-error");
    if (result.ok) {
      input.setCustomValidity("");
      error.textContent = "";
      error.hidden = true;
    } else {
      input.setCustomValidity(result.reason);
      error.textContent = result.reason;
      error.hidden = false;
    }
    this.renderResult(result);
    return result;
  }

  /** Clear the textarea and the result. */
  clear() {
    const input = document.getElementById("command-input");
    input.value = "";
    input.setCustomValidity("");
    const error = document.getElementById("command-error");
    error.textContent = "";
    error.hidden = true;
    this.lastResult = null;
    const panel = document.getElementById("result-panel");
    panel.setAttribute("data-state", "idle");
    const host = document.getElementById("scan-result");
    host.replaceChildren(el("p", "muted", "Scan a command to see how the shell reads it."));
  }

  /**
   * Put one of the example commands in the textarea and scan it.
   *
   * :param index: The index in EXAMPLES.
   * :return: The scan result, or null for an unknown index.
   */
  useSample(index) {
    const sample = EXAMPLES[index];
    if (!sample) {
      return null;
    }
    const input = document.getElementById("command-input");
    input.value = sample.command;
    return this.scan(sample.command);
  }

  /** Render the four rule cards and the pre-flight checklist. */
  renderRules() {
    const host = document.getElementById("rules-list");
    host.replaceChildren();
    for (const rule of RULES) {
      const card = el("article", "rule-card");
      card.setAttribute("id", `rule-${rule.id}`);
      const head = el("div", "rule-head");
      head.append(el("span", "rule-number", String(rule.number).padStart(2, "0")));
      head.append(el("h3", "rule-title", rule.title));
      card.append(head);
      card.append(el("p", "rule-tagline", rule.tagline));
      card.append(el("p", "rule-principle", rule.principle));
      card.append(el("p", "rule-why", rule.why));
      const examples = el("div", "rule-examples");
      const isNodeRule = rule.id === "argv-arrays-over-shell-strings";
      const bad = el("div", "example example-bad");
      bad.append(el("span", "example-label", isNodeRule ? "Unsafe · shell string" : "Unsafe"));
      bad.append(el("code", "example-code", rule.unsafeExample));
      const good = el("div", "example example-good");
      good.append(el("span", "example-label", isNodeRule ? "Safe · Node argv" : "Safe"));
      good.append(el("code", "example-code", rule.safeExample));
      examples.append(bad, good);
      card.append(examples);
      card.append(el("p", "rule-scanner", rule.scannerChecks));
      host.append(card);
    }
    const pre = document.getElementById("preflight-list");
    pre.replaceChildren();
    for (const item of PREFLIGHT) {
      pre.append(el("li", null, item));
    }
  }

  /** Render the example buttons. */
  renderSamples() {
    const host = document.getElementById("sample-buttons");
    host.replaceChildren();
    EXAMPLES.forEach((sample, index) => {
      const button = el("button", "sample-button");
      button.setAttribute("type", "button");
      button.setAttribute("data-sample-index", String(index));
      button.append(el("span", "sample-label", sample.label));
      button.append(el("code", "sample-command", sample.command));
      button.addEventListener("click", () => this.useSample(index));
      host.append(button);
    });
  }

  /** Render the scanner's limits. */
  renderLimits() {
    const host = document.getElementById("limits-list");
    host.replaceChildren();
    for (const item of LIMITS) {
      host.append(el("li", null, item));
    }
  }

  /**
   * Render one scan result into #scan-result.
   *
   * :param result: A result from scanCommand().
   */
  renderResult(result) {
    const host = document.getElementById("scan-result");
    const panel = document.getElementById("result-panel");
    host.replaceChildren();
    if (!result.ok) {
      panel.setAttribute("data-state", "error");
      host.append(el("p", "result-error", result.reason));
      return;
    }
    const summary = result.summary;
    panel.setAttribute("data-state", summary.clean ? "clean" : summary.highest);

    const head = el("div", "result-head");
    head.append(el("h3", "result-title", "Scan result"));
    const chips = el("div", "summary-chips");
    if (summary.clean) {
      chips.append(el("span", "chip chip-clean", "No findings"));
    } else {
      for (const severity of SEVERITY_ORDER) {
        if (summary.counts[severity] > 0) {
          chips.append(el("span", `chip chip-${severity}`, `${summary.counts[severity]} ${severity}`));
        }
      }
    }
    head.append(chips);
    host.append(head);

    if (summary.clean) {
      host.append(el("p", "result-summary result-summary-clean", "These four checks found no quoting or argument-boundary problems in the command."));
    } else {
      const total = summary.findings;
      host.append(el("p", "result-summary", `${total} finding${total === 1 ? "" : "s"} in ${summary.words} word${summary.words === 1 ? "" : "s"}. Most serious first.`));
    }

    if (result.findings.length > 0) {
      const list = el("ol", "findings");
      for (const finding of result.findings) {
        const item = el("li", `finding finding-${finding.severity}`);
        item.setAttribute("data-severity", finding.severity);
        const top = el("div", "finding-top");
        top.append(el("span", `badge badge-${finding.severity}`, finding.severity.toUpperCase()));
        top.append(el("span", "finding-rule", finding.ruleTitle));
        top.append(el("code", "evidence", finding.evidence));
        item.append(top);
        item.append(el("h4", "finding-title", finding.title));
        item.append(el("p", "finding-message", finding.message));
        const fix = el("p", "finding-fix");
        fix.append(el("strong", null, "Fix: "));
        fix.append(finding.fix);
        item.append(fix);
        list.append(item);
      }
      host.append(list);
    }

    const wordsBlock = el("div", "words-block");
    wordsBlock.append(el("h4", "block-title", "What the shell sees"));
    wordsBlock.append(el("p", "hint", "Each word in order, after the shell has removed quotes and parsed operators. A word marked unquoted is where field splitting and pathname expansion can change the argument list."));
    if (result.words.length === 0) {
      wordsBlock.append(el("p", "muted", "No words were found."));
    } else {
      const ol = el("ol", "word-list");
      for (const word of result.words) {
        const item = el("li", `word word-risk-${word.risk}`);
        item.setAttribute("data-risk", word.risk);
        const top = el("div", "word-top");
        top.append(el("span", "word-index", String(word.index + 1)));
        top.append(el("code", "word-source", word.source));
        top.append(el("span", "word-role", ROLE_LABELS[word.role] || "word"));
        if (word.risk !== "none") {
          top.append(el("span", `word-risk-label word-risk-label-${word.risk}`, word.risk));
        }
        item.append(top);
        item.append(el("p", "word-means", word.interpretation));
        ol.append(item);
      }
      wordsBlock.append(ol);
    }
    host.append(wordsBlock);

    host.append(el("p", "result-caveat", "A clean scan does not prove the command is safe. This is a heuristic check of quoting and argument boundaries, not a sandbox, and it does not judge what the command does."));
  }
}

export class App {
  static EXAMPLES = EXAMPLES;
  static page = new Page();
}

// In a browser the module runs after the HTML has been parsed (module scripts are
// deferred). Tests install a DOM stand-in and import this file the same way.
if (typeof document !== "undefined") {
  App.page.start();
}
