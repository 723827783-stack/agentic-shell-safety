// Unit tests for the pure scanner and rule data.
// Run: node --test "tests/*.test.mjs"   (quote the glob: Node 22 does not take a folder)
// No DOM, no runtime, no network. These tests import shell-safety.js directly.

import assert from "node:assert/strict";
import test from "node:test";
import {
  LIMITS,
  MAX_COMMAND_LENGTH,
  PREFLIGHT,
  RULE_IDS,
  RULES,
  explainRule,
  getChecklist,
  scanCommand,
} from "../shell-safety.js";

/** All findings of one severity, as rule ids, in report order. */
function rulesAt(result, severity) {
  return result.findings.filter((f) => f.severity === severity).map((f) => f.ruleId);
}

test("rule data: four unique rules, each with both examples, preflight and limits", () => {
  assert.deepEqual(RULES.map((r) => r.id), RULE_IDS);
  assert.equal(new Set(RULE_IDS).size, 4);
  for (const rule of RULES) {
    for (const key of ["title", "tagline", "principle", "why", "scannerChecks", "fix"]) {
      assert.ok(typeof rule[key] === "string" && rule[key].length > 20, `${rule.id}.${key} is missing`);
    }
    for (const key of ["unsafeExample", "safeExample"]) {
      assert.ok(typeof rule[key] === "string" && rule[key].length > 0, `${rule.id}.${key} is missing`);
    }
    // Each unsafe example must actually trip the scanner, and each safe example must
    // come back clean. This keeps the rule text honest.
    const bad = scanCommand(rule.unsafeExample);
    assert.equal(bad.ok, true, `${rule.id} unsafe example does not scan`);
    if (rule.id === "spaces-and-glob-chars") {
      // An unquoted space is not a finding the scanner can prove: the split is the point,
      // and it shows in the parsed word list. (The glob half of the rule is a low finding.)
      assert.deepEqual(bad.words.slice(-2).map((w) => w.value), ["my", "notes.txt"]);
      assert.equal(bad.summary.clean, true);
    } else if (rule.id === "argv-arrays-over-shell-strings") {
      // The unsafe example is a shell string; the safe example is Node code, not a shell
      // command, so only the unsafe one can be scanned.
      assert.ok(bad.findings.some((f) => f.severity === "high"), `${rule.id}: unsafe example produced no high finding`);
      assert.match(rule.safeExample, /shell: false/);
      continue;
    } else {
      assert.ok(bad.findings.some((f) => f.severity === "high" || f.severity === "medium"), `${rule.id}: unsafe example "${rule.unsafeExample}" produced no high/medium finding: ${JSON.stringify(bad.findings)}`);
    }
    const good = scanCommand(rule.safeExample);
    assert.equal(good.ok, true, `${rule.id} safe example does not scan`);
    assert.equal(good.summary.clean, true, `${rule.id}: safe example "${rule.safeExample}" is not clean: ${JSON.stringify(good.findings.map((f) => [f.title, f.evidence]))}`);
  }
  assert.ok(PREFLIGHT.length >= 4);
  assert.equal(LIMITS.length, 6);
  assert.ok(LIMITS.some((line) => line.includes("never executes")));
  assert.ok(LIMITS.some((line) => line.includes("does not prove")));
});

test("empty, whitespace-only and over-long input are refused without throwing", () => {
  for (const input of ["", "   ", "\n\t"]) {
    const result = scanCommand(input);
    assert.equal(result.ok, false);
    assert.equal(result.field, "command");
    assert.match(result.reason, /Enter a POSIX shell command/);
  }
  const long = scanCommand("a".repeat(MAX_COMMAND_LENGTH + 1));
  assert.equal(long.ok, false);
  assert.equal(long.field, "command");
  assert.match(long.reason, /4000/);
  // Exactly at the limit is accepted.
  const atLimit = scanCommand("a".repeat(MAX_COMMAND_LENGTH));
  assert.equal(atLimit.ok, true);
});

test("single-quote bridge: the trap is high risk, the '\\'' bridge is clean and literal", () => {
  const trap = scanCommand("echo 'It\\'s fine'");
  assert.equal(trap.ok, true);
  assert.equal(trap.summary.highest, "high");
  assert.ok(trap.findings.some((f) => f.ruleId === "single-quote-escaping" && f.title.includes("Backslash does not escape")));
  assert.ok(trap.findings.some((f) => f.title === "Unclosed single quote"));
  assert.equal(trap.summary.clean, false);
  // Both words the lexer complained about carry the high-risk mark.
  assert.equal(trap.words[1].risk, "high");
  assert.equal(trap.words[2].risk, "high");

  const safe = scanCommand("echo 'It'\\''s fine'");
  assert.equal(safe.ok, true);
  assert.equal(safe.summary.clean, true, JSON.stringify(safe.findings));
  assert.equal(safe.summary.findings, 0);
  assert.equal(safe.words.length, 2);
  assert.equal(safe.words[1].value, "It's fine");
  assert.equal(safe.words[1].literal, true);

  // A double-quoted apostrophe needs no bridge at all.
  assert.equal(scanCommand("echo \"It's fine\"").summary.clean, true);
  // A trailing backslash is a legal literal in a single-quoted string when the word ends.
  assert.equal(scanCommand("printf '%s' 'C:\\'").summary.clean, true);
});

test("unclosed single and double quotes are syntax findings", () => {
  const single = scanCommand("echo 'hello");
  assert.ok(single.findings.some((f) => f.ruleId === "single-quote-escaping" && f.title === "Unclosed single quote"));
  assert.equal(single.summary.highest, "high");

  const double = scanCommand("echo \"hello");
  assert.ok(double.findings.some((f) => f.ruleId === "syntax" && f.title === "Unclosed double quote"));
  assert.equal(double.summary.highest, "high");
  assert.equal(scanCommand("echo 'ok'").summary.clean, true);
  assert.equal(scanCommand("echo \"ok\"").summary.clean, true);
});

test("unquoted variables become one medium finding each; quoted variables are clean", () => {
  const bad = scanCommand("cp $src $dest");
  assert.equal(bad.summary.counts.medium, 2);
  assert.equal(bad.summary.counts.high, 0);
  assert.deepEqual(rulesAt(bad, "medium"), ["variables-and-metacharacters", "variables-and-metacharacters"]);
  assert.deepEqual(bad.findings.map((f) => f.evidence), ["$src", "$dest"]);
  assert.ok(bad.findings.every((f) => f.title === "Unquoted variable expansion"));
  assert.equal(bad.words[1].role, "argument");
  assert.equal(bad.words[1].risk, "medium");
  assert.match(bad.words[1].interpretation, /field splitting and pathname expansion/);

  const good = scanCommand("cp -- \"$src\" \"$dest\"");
  assert.equal(good.summary.clean, true);
  assert.equal(good.words.length, 4);
  assert.equal(good.words[1].value, "--");
  assert.equal(good.words[2].quoting, "double");
  assert.equal(good.words[2].literal, false);
  assert.match(good.words[2].interpretation, /^One argument after expansion/);

  // ${...}, positional parameters and mixed quoting are expanded too.
  assert.equal(scanCommand("echo ${name}").findings.length, 1);
  assert.equal(scanCommand("echo \"${name}\"").summary.clean, true);
  assert.equal(scanCommand("echo $1").findings.length, 1);
  assert.equal(scanCommand("echo \"$1\"").summary.clean, true);
  assert.equal(scanCommand("echo \"$HOME/${dir}/x\"").summary.clean, true);
});

test("positional parameters: unquoted $@ is medium, \"$@\" is clean, \"$*\" is an info note", () => {
  const at = scanCommand("printf '%s\\n' \"$@\"");
  assert.equal(at.summary.clean, true);
  assert.match(at.words[2].interpretation, /separate arguments, each kept whole/);

  const unquotedAt = scanCommand("printf '%s\\n' $@");
  assert.equal(unquotedAt.summary.counts.medium, 1);
  assert.equal(unquotedAt.findings[0].title, "Unquoted positional parameters");
  assert.match(unquotedAt.findings[0].fix, /"\$@"/);

  const star = scanCommand("printf '%s\\n' \"$*\"");
  assert.equal(star.summary.counts.info, 1);
  assert.equal(star.summary.counts.high + star.summary.counts.medium + star.summary.counts.low, 0);
  assert.equal(star.findings[0].title, "Quoted $* joins the positional parameters");
  assert.equal(star.summary.highest, "info");
});

test("literal unquoted glob characters are low findings; quoting them silences the note", () => {
  const glob = scanCommand("rm -f *.tmp");
  assert.equal(glob.summary.counts.low, 1);
  assert.equal(glob.findings[0].ruleId, "spaces-and-glob-chars");
  assert.equal(glob.findings[0].title, "Unquoted glob pattern");
  assert.match(glob.words[2].interpretation, /^Unquoted glob pattern/);
  assert.equal(glob.summary.highest, "low");

  assert.equal(scanCommand("rm -f '*.tmp'").summary.clean, true);
  assert.equal(scanCommand("rm -f \"*.tmp\"").summary.clean, true);
  assert.equal(scanCommand("rm -f ?.txt").summary.counts.low, 1);
  assert.equal(scanCommand("rm -f [ab].txt").summary.counts.low, 1);
  // A glob inside double quotes is literal.
  assert.equal(scanCommand("echo \"a* b?\"").summary.clean, true);
});

test("spaces split words; the word list shows the argument boundaries", () => {
  const split = scanCommand("grep -n TODO my notes.txt");
  assert.equal(split.ok, true);
  assert.equal(split.summary.clean, true); // spaces are not a quoting bug, they are the split itself
  assert.deepEqual(split.words.map((w) => w.value), ["grep", "-n", "TODO", "my", "notes.txt"]);
  assert.equal(split.words[0].role, "command");
  assert.equal(split.words[1].role, "argument");

  const quoted = scanCommand("grep -n TODO -- 'my notes.txt'");
  assert.deepEqual(quoted.words.map((w) => w.value), ["grep", "-n", "TODO", "--", "my notes.txt"]);
  assert.equal(quoted.words[4].value, "my notes.txt");
});

test("eval and shells with -c that embed an expansion are high findings", () => {
  const evalResult = scanCommand("eval \"cd $dir\"");
  assert.equal(evalResult.summary.counts.high, 1);
  assert.match(evalResult.findings[0].title, /^eval parses/);
  assert.equal(evalResult.findings[0].ruleId, "variables-and-metacharacters");
  assert.match(evalResult.findings[0].message, /argv array|spawn/);
  assert.equal(scanCommand("echo eval").summary.clean, true, "a word that merely looks like eval is not a command");
  assert.equal(scanCommand("echo $(eval \"$x\")").summary.counts.high, 1, "eval inside a substitution is still a command");

  const shc = scanCommand("sh -c \"rm -rf $build_dir/*\"");
  assert.equal(shc.summary.counts.high, 1);
  assert.match(shc.findings[0].title, /^A shell -c command string is built from an expansion/);
  assert.match(shc.findings[0].fix, /positional parameters/);

  // A fixed single-quoted command string is flagged info only: the scanner does not look inside.
  const fixed = scanCommand("sh -c 'echo $HOME'");
  assert.equal(fixed.summary.counts.high, 0);
  assert.equal(fixed.summary.counts.info, 1);
  assert.match(fixed.findings[0].title, /parsed by a second shell/);

  // bash -lc and find -exec sh -c are found too.
  assert.equal(scanCommand("bash -lc \"echo $x\"").summary.counts.high, 1);
  assert.equal(scanCommand("find . -name '*.log' -exec sh -c \"rm -f $1\" _ {} \\;").summary.counts.high >= 1, true);
});

test("command substitution is medium unquoted, clean when quoted, and its inside is scanned", () => {
  const bad = scanCommand("echo $(date)");
  assert.equal(bad.summary.counts.medium, 1);
  assert.equal(bad.findings[0].title, "Unquoted command substitution");
  assert.equal(scanCommand("echo \"$(date)\"").summary.clean, true);
  assert.equal(scanCommand("echo `date`").findings[0].severity, "medium");
  // Arithmetic and section-length expansions are numeric and are not flagged.
  assert.equal(scanCommand("echo $((1 + 2))").summary.clean, true);
  assert.equal(scanCommand("echo ${#name}").summary.clean, true);

  // The command inside $(...) is scanned as its own command line. A quoted
  // substitution is safe on the outside, but an unquoted variable inside still splits
  // in the subshell that runs it.
  const inside = scanCommand("echo \"$(cp $src $dest)\"");
  assert.equal(inside.summary.counts.medium, 2);
  assert.ok(inside.findings.every((f) => f.nested === true && f.message.startsWith("Inside the command substitution: ")));
  assert.ok(inside.findings.every((f) => f.wordIndex === 1));
  assert.equal(inside.summary.highest, "medium");
  const cleanInside = scanCommand("echo \"$(cp -- \"$src\" \"$dest\")\"");
  assert.equal(cleanInside.summary.clean, true, JSON.stringify(cleanInside.findings));
  // eval inside a substitution is found too.
  assert.equal(scanCommand("echo $(eval \"$x\")").summary.counts.high, 1);
});

test("POSIX assignment words are not split; a later use still has to be quoted", () => {
  assert.equal(scanCommand("x=$dir").summary.clean, true);
  assert.equal(scanCommand("x=$dir").words[0].role, "assignment");
  assert.equal(scanCommand("x=$dir y=$other").summary.clean, true);
  assert.equal(scanCommand("x=$dir; cp \"$x\" \"$dest\"").summary.clean, true);
  const later = scanCommand("x=$dir; cp $x \"$dest\"");
  assert.equal(later.summary.counts.medium, 1);
  assert.equal(later.findings[0].evidence, "$x");
  // An assignment-looking argument after the command is an ordinary argument and is checked.
  assert.equal(scanCommand("env x=$dir").summary.counts.medium, 1);
});

test("comments, operator boundaries, redirections and comments with $ are handled", () => {
  const comment = scanCommand("echo hi # $dir 'unclosed");
  assert.equal(comment.summary.clean, true, JSON.stringify(comment.findings));

  const pipeline = scanCommand("echo hi | grep h");
  assert.equal(pipeline.summary.clean, true);
  assert.deepEqual(pipeline.words.map((w) => w.role), ["command", "argument", "command", "argument"]);
  assert.equal(pipeline.tokens.some((t) => t.type === "operator" && t.source === "|"), true);

  const redirect = scanCommand("echo hi > $out");
  assert.equal(redirect.summary.counts.medium, 1);
  assert.equal(redirect.words[2].role, "redirection-target");
  assert.equal(scanCommand("echo hi > \"$out\"").summary.clean, true);
  assert.equal(scanCommand("2>/dev/null echo hi").summary.clean, true);

  const list = scanCommand("cd /tmp && rm -f file; echo done");
  assert.equal(list.summary.counts.low + list.summary.counts.medium + list.summary.counts.high, 0);
});

test("data inside quotes is not read as code", () => {
  assert.equal(scanCommand("echo '$dir $(date) `x` *'").summary.clean, true);
  assert.equal(scanCommand("echo \"$dir; \\$(date) \\`x\\` *\"").summary.clean, true);
  assert.equal(scanCommand("echo 'eval rm -rf /'").summary.clean, true);
  assert.equal(scanCommand("grep -n 'TODO' 'my notes.txt'").summary.clean, true);
});

test("syntax edge cases return findings instead of throwing", () => {
  for (const input of ["echo $(date", "echo ${dir", "echo `date", "echo $((1 + 2)", "echo $'unclosed"]) {
    const result = scanCommand(input);
    assert.equal(result.ok, true, input);
    assert.equal(result.summary.highest, "high", input);
    assert.ok(result.findings.some((f) => f.ruleId === "syntax"), `${input}: ${JSON.stringify(result.findings.map((f) => f.title))}`);
  }
  // A lone operator has no words and is refused rather than called clean.
  assert.equal(scanCommand(";").ok, false);
  assert.equal(scanCommand("# just a comment").ok, false);
  // Unusual but balanced characters do not throw.
  for (const input of ["echo $", "echo \"$\"", "echo \\", "echo 'a'\"b\"c", "echo {a,b}"]) {
    assert.doesNotThrow(() => scanCommand(input));
    assert.equal(scanCommand(input).ok, true, input);
  }
});

test("results are deterministic plain JSON", () => {
  const input = "sh -c \"rm -rf $build_dir/*\" && echo 'It\\'s fine' $x *.log";
  const a = scanCommand(input);
  const b = scanCommand(input);
  assert.deepEqual(a, b);
  assert.deepEqual(JSON.parse(JSON.stringify(a)), a);
  const seeds = a.findings.map((f) => [f.severity, f.ruleId, f.title, f.evidence]);
  assert.ok(seeds.length >= 3);
  for (const finding of a.findings) {
    for (const key of ["ruleId", "severity", "title", "evidence", "message", "fix", "ruleTitle"]) {
      assert.equal(typeof finding[key], "string", key);
    }
    assert.ok(["high", "medium", "low", "info"].includes(finding.severity));
  }
  for (const word of a.words) {
    for (const key of ["role", "source", "quoting", "interpretation", "risk"]) {
      assert.equal(typeof word[key], "string", key);
    }
  }
  assert.deepEqual(a.summary.counts, { high: a.findings.filter((f) => f.severity === "high").length, medium: a.findings.filter((f) => f.severity === "medium").length, low: a.findings.filter((f) => f.severity === "low").length, info: a.findings.filter((f) => f.severity === "info").length });
  assert.equal(a.summary.findings, a.findings.length);
});

test("getChecklist() and explainRule() expose the same four rules", () => {
  const checklist = getChecklist();
  assert.equal(checklist.ok, true);
  assert.deepEqual(checklist.rules.map((r) => r.id), RULE_IDS);
  assert.equal(checklist.preflight.length, PREFLIGHT.length);
  assert.equal(checklist.limits.length, LIMITS.length);
  assert.match(checklist.attribution, /Apache-2\.0/);
  for (const rule of checklist.rules) {
    assert.equal(typeof rule.principle, "string");
    assert.equal(typeof rule.unsafeExample, "string");
    assert.equal(typeof rule.safeExample, "string");
  }

  for (const id of RULE_IDS) {
    const explained = explainRule(id);
    assert.equal(explained.ok, true);
    assert.equal(explained.rule.id, id);
    assert.equal(explained.rule.fix.length > 20, true);
    assert.equal(explained.preflight.length, PREFLIGHT.length);
  }

  const unknown = explainRule("not-a-rule");
  assert.equal(unknown.ok, false);
  assert.equal(unknown.field, "ruleId");
  assert.match(unknown.reason, /Unknown ruleId/);
  assert.match(unknown.reason, /single-quote-escaping/);
  assert.deepEqual(explainRule("not-a-rule"), explainRule("not-a-rule"));
  // None of the public rule data contains a placeholder or template marker.
  assert.ok(!JSON.stringify([checklist, explainRule("single-quote-escaping")]).includes("TODO"));
});
