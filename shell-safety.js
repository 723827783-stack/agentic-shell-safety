// Agentic Shell Safety: domain rules and a static POSIX shell quoting scanner.
//
// This module is plain ES modules with no DOM, network or Node APIs, so the page
// (script.js), the site actions (site-actions.js) and the action bridge other agent
// sites load (bridge/bridge-actions.js) all run the same code.
//
// The four rules are adapted from the Shell Quoting & Argument-Safety Pack
// (Apache-2.0), authored for this project. The scanner never runs a command.

export const MAX_COMMAND_LENGTH = 4000;

export const RULE_IDS = [
  "single-quote-escaping",
  "spaces-and-glob-chars",
  "variables-and-metacharacters",
  "argv-arrays-over-shell-strings",
];

/** Severity order, most serious first. */
export const SEVERITIES = ["high", "medium", "low", "info"];

export const RULES = [
  {
    id: "single-quote-escaping",
    number: 1,
    title: "Embedding a literal single quote",
    tagline: "Single quotes are literal: bridge the quote, do not backslash it",
    principle:
      "In POSIX sh and bash, every character inside single quotes is literal, including a backslash. You cannot escape a single quote from inside single quotes. End the quote, add an escaped quote and reopen it: 'It'\\''s fine'. When the text needs no expansion, double quotes also work: \"It's fine\".",
    why:
      "Writing 'It\\'s fine' does not mean \"It's fine\". The backslash is a literal character, the quote after it closes the string, and the remaining text is parsed as shell syntax. The shell usually reports an unclosed quote; when it does not, the argument list is not what the author meant.",
    unsafeExample: "echo 'It\\'s fine'",
    safeExample: "echo 'It'\\''s fine'",
    scannerChecks:
      "Flags a single quote that is never closed, and a backslash right before a closing quote when the word continues (the '\\'' trap). A bridge written as '\\'' produces no finding.",
    fix:
      "Write '\\'' where the literal quote belongs (close, escaped quote, reopen), or wrap the whole argument in double quotes when there is nothing to expand.",
  },
  {
    id: "spaces-and-glob-chars",
    number: 2,
    title: "Spaces, globs and option-like values",
    tagline: "If it is one argument, quote it, and put -- before positional values",
    principle:
      "Quote any argument that contains whitespace, glob characters (*, ?, [...]), or shell metacharacters (;, &, |, <, >, (, ), $, backtick). Unquoted whitespace separates arguments; an unquoted pattern is replaced by matching file names. Put -- before positional arguments that could begin with -, so a value is not read as an option.",
    why:
      "The shell splits an unquoted line into words before the program starts. my notes.txt is two arguments, not one file name. A filename or value beginning with - can be consumed as an option; -- ends option parsing for most utilities.",
    unsafeExample: "grep -n FIXME my notes.txt",
    safeExample: "grep -n FIXME -- 'my notes.txt'",
    scannerChecks:
      "Flags literal unquoted glob characters (*, ?, [) in a word. It cannot know whether a space was meant to be inside one argument: read the word list to see the split. It does not decide whether -- is needed; that stays a manual check.",
    fix:
      "Wrap each argument that should stay one value in single or double quotes, and place -- before positional values. Quote a literal glob character too.",
  },
  {
    id: "variables-and-metacharacters",
    number: 3,
    title: "Quote expansions; never re-parse data as code",
    tagline: "Write \"$var\", \"$@\" and \"$(command)\"; keep data out of eval",
    principle:
      "Write \"$var\", \"$@\" and \"$(command)\" so the result of an expansion stays one argument and glob characters in it are not expanded again. \"$@\" keeps each positional parameter separate; \"$*\" joins them into one argument. Never build code for eval or sh -c from values you do not control: they parse their string a second time.",
    why:
      "An unquoted expansion is split on IFS (space, tab, newline) and may then be pathname-expanded, so one variable value can become several arguments or a glob. eval and sh -c re-parse their input as shell syntax: a value containing ; or $() becomes code. A quoted \"$(command)\" is not split, but the command still runs, so only substitute commands you trust.",
    unsafeExample: "eval \"cp $src $dst\"",
    safeExample: "cp -- \"$src\" \"$dst\"",
    scannerChecks:
      "Flags unquoted $var, ${...}, $1, $@, $*, $(...) and backticks; a quoted \"$*\"; eval; and a shell -c string that contains an expansion. It treats assignment words such as dir=$path as not split (POSIX).",
    fix:
      "Quote expansions: \"$var\", \"${var}\", \"$@\", \"$(command)\". Use \"$@\" instead of \"$*\". Remove eval; pass values as separate arguments, or to sh -c as positional parameters after the command string.",
  },
  {
    id: "argv-arrays-over-shell-strings",
    number: 4,
    title: "Pass argv arrays, not shell strings",
    tagline: "When your program runs a command, skip the shell",
    principle:
      "When a program builds a command line, prefer an argument vector and a direct exec: Node spawn(command, args, { shell: false }), Python subprocess.run([...], shell=False), Rust Command::new(...).args([...]), or a shell array expanded as \"${arr[@]}\". With argv there is no second shell parse, so spaces, quotes and metacharacters in values are just data.",
    why:
      "Every boundary where a string is handed to a shell adds a parser. Values containing spaces, quotes or ; can change the argument list or become new commands. An argv array passes each value directly, so quoting problems disappear instead of being escaped.",
    unsafeExample: "sh -c \"rm -rf $dir\"",
    safeExample: "spawn(\"rm\", [\"-rf\", \"--\", dir], { shell: false })",
    scannerChecks:
      "This is a design rule and cannot be read from one shell command. eval and sh -c findings point here: if you control the calling program, replace the constructed string with an argv array.",
    fix:
      "Call the program directly with an array of arguments instead of concatenating a command string. If you must start a shell, pass data after the command string as positional parameters and quote every expansion.",
  },
];

export const PREFLIGHT = [
  "Does each value that must stay one argument sit inside single or double quotes?",
  "Is every variable, positional parameter and command substitution quoted: \"$var\", \"$@\", \"$(cmd)\"?",
  "Does every literal single quote use the '\\'' bridge (or sit inside double quotes)?",
  "Is there a -- before positional values that might begin with -?",
  "Could the calling program pass an argv array instead of building a shell string?",
  "Read the word list once more: is this the argument list you meant?",
];

export const LIMITS = [
  "Static and local: the scanner never executes the command and sends nothing anywhere.",
  "A heuristic tokenizer for POSIX sh/bash command lines. It understands single and double quotes, backslash escapes, $ expansions, command substitution, globs, comments and the usual operators. It is not a full shell parser.",
  "Not modelled: here-documents, function definitions, case and [[ ]] syntax, arithmetic for loops, aliases, shell options, and other shells such as zsh, cmd.exe or PowerShell. Bash ANSI-C quoting ($'...') is recognised as a literal, but its escapes are not decoded.",
  "Command substitutions $(...) and backticks are scanned recursively as commands. The command string of eval or shell -c is not parsed as a nested command (a fixed sh -c string gets an info note only).",
  "It reports quoting and argument-boundary risks only. It does not judge whether a command is destructive, authorised or wise, whether files exist, or whether a variable's value can be trusted.",
  "It does not decide when -- is needed. A scan with no findings does not prove the command is safe.",
];

const RULE_BY_ID = new Map(RULES.map((rule) => [rule.id, rule]));
const RULE_TITLE = new Map(RULES.map((rule) => [rule.id, `Rule ${rule.number}: ${rule.title}`]));
RULE_TITLE.set("syntax", "Syntax");

const GLOB_CHARS = new Set(["*", "?", "["]);
const OPERATOR_START = new Set(["|", "&", ";", "(", ")", "<", ">", "\n"]);

/** Return a short, single-line copy of a piece of evidence. */
function clip(text, max = 100) {
  const flat = String(text).replace(/\s+/g, " ").trim();
  if (flat.length <= max) {
    return flat;
  }
  return `${flat.slice(0, max - 1)}…`;
}

/** Return a finding object; ruleTitle is filled in when the scan finishes. */
function makeFinding(ruleId, severity, title, evidence, message, fix, start, end, wordIndex) {
  return {
    ruleId,
    severity,
    title,
    evidence: clip(evidence),
    message,
    fix,
    start,
    end,
    wordIndex: wordIndex === undefined ? null : wordIndex,
  };
}

/**
 * Find a control or redirection operator at the start of a word.
 *
 * :param input: The whole command.
 * :param i: The index to read at.
 * :return: {text, length, control, redirect}, or null.
 */
function matchOperator(input, i) {
  const rest = input.slice(i, i + 8);
  if (rest.startsWith("&&")) return { text: "&&", length: 2, control: true, redirect: false };
  if (rest.startsWith("||")) return { text: "||", length: 2, control: true, redirect: false };
  if (rest.startsWith(";;")) return { text: ";;", length: 2, control: true, redirect: false };
  if (rest.startsWith("|&")) return { text: "|&", length: 2, control: true, redirect: false };
  const redirect = /^(\d*)(&>>|&>|<<<|<<-|<<|<>|<&|>>|>\||>&|>|<)/.exec(rest);
  if (redirect) {
    return { text: redirect[0], length: redirect[0].length, control: false, redirect: true };
  }
  if (rest[0] === "|" || rest[0] === "&" || rest[0] === ";") {
    return { text: rest[0], length: 1, control: true, redirect: false };
  }
  if (rest[0] === "(" || rest[0] === ")" || rest[0] === "\n") {
    return { text: rest[0], length: 1, control: true, redirect: false };
  }
  return null;
}

/** True when a character ends a word. */
function isWordBreakAt(input, i) {
  if (i >= input.length) {
    return true;
  }
  const ch = input[i];
  return ch === " " || ch === "\t" || ch === "\r" || OPERATOR_START.has(ch);
}

/** True when the source starts like a shell variable assignment (NAME=...). */
function isAssignmentWord(word) {
  return /^[A-Za-z_][A-Za-z0-9_]*=/.test(word.source);
}

/** Find the end (exclusive) of a $(...) command substitution that starts at i. */
function readCommandSubstitution(input, i) {
  let j = i + 2;
  let depth = 1;
  let quote = null;
  while (j < input.length) {
    const ch = input[j];
    if (quote === "'") {
      if (ch === "'") quote = null;
      j += 1;
      continue;
    }
    if (quote === '"') {
      if (ch === "\\") {
        j += 2;
        continue;
      }
      if (ch === '"') quote = null;
      j += 1;
      continue;
    }
    if (ch === "\\") {
      j += 2;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      j += 1;
      continue;
    }
    if (ch === "(") {
      depth += 1;
    } else if (ch === ")") {
      depth -= 1;
      if (depth === 0) {
        return j + 1;
      }
    }
    j += 1;
  }
  return -1;
}

/** Find the end (exclusive) of arithmetic $((...)) that starts at i. */
function readArithmetic(input, i) {
  let j = i + 1;
  let depth = 0;
  while (j < input.length) {
    const ch = input[j];
    if (ch === "(") {
      depth += 1;
    } else if (ch === ")") {
      depth -= 1;
      if (depth === 0) {
        return j + 1;
      }
    }
    j += 1;
  }
  return -1;
}

/** Find the end (exclusive) of a ${...} expansion that starts at i. */
function readBraceExpansion(input, i) {
  let j = i + 2;
  let depth = 1;
  let quote = null;
  while (j < input.length) {
    const ch = input[j];
    if (ch === "\\") {
      j += 2;
      continue;
    }
    if (quote !== null) {
      if (ch === quote) quote = null;
      j += 1;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      j += 1;
      continue;
    }
    if (ch === "{") {
      depth += 1;
    } else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        return j + 1;
      }
    }
    j += 1;
  }
  return -1;
}

/** Find the end (exclusive) of a backtick substitution that starts at i. */
function readBacktick(input, i) {
  let j = i + 1;
  while (j < input.length) {
    if (input[j] === "\\") {
      j += 2;
      continue;
    }
    if (input[j] === "`") {
      return j + 1;
    }
    j += 1;
  }
  return -1;
}

/** Find the end (exclusive) of a bash $'...' literal that starts at i. */
function readAnsiC(input, i) {
  let j = i + 2;
  while (j < input.length) {
    if (input[j] === "\\") {
      j += 2;
      continue;
    }
    if (input[j] === "'") {
      return j + 1;
    }
    j += 1;
  }
  return -1;
}

/**
 * Tokenize a command line into words, operators and comments.
 *
 * :param input: The command.
 * :return: {tokens, words, findings}. Word objects carry segments, expansions and globs.
 */
function lex(input) {
  const tokens = [];
  const words = [];
  const findings = [];
  let i = 0;
  let word = null;

  function appendText(quote, text, start, end) {
    const last = word.segments[word.segments.length - 1];
    if (last && last.quote === quote) {
      last.text += text;
      last.end = end;
    } else {
      word.segments.push({ quote, text, start, end });
    }
  }

  function addExpansion(quote, kind, source, start, end) {
    appendText(quote, source, start, end);
    word.expansions.push({ kind, source, quote, start, end });
  }

  function flushWord(end) {
    if (word === null) {
      return;
    }
    word.end = end;
    word.source = input.slice(word.start, end);
    const quotes = new Set(word.segments.filter((s) => s.text.length > 0).map((s) => s.quote));
    word.quoting = quotes.size === 0 ? "none" : quotes.size === 1 ? [...quotes][0] : "mixed";
    word.literal = word.expansions.length === 0;
    word.value = word.segments.map((s) => s.text).join("");
    const index = words.length;
    word.index = index;
    words.push(word);
    tokens.push({ type: "word", source: word.source, start: word.start, end: word.end, wordIndex: index });
    word = null;
  }

  while (i < input.length) {
    const ch = input[i];

    if (ch === " " || ch === "\t" || ch === "\r") {
      flushWord(i);
      i += 1;
      continue;
    }
    if (ch === "\n") {
      flushWord(i);
      tokens.push({ type: "operator", source: "\n", start: i, end: i + 1, control: true, redirect: false });
      i += 1;
      continue;
    }
    if (word === null) {
      const op = matchOperator(input, i);
      if (op !== null) {
        tokens.push({ type: "operator", source: op.text, start: i, end: i + op.length, control: op.control, redirect: op.redirect });
        i += op.length;
        continue;
      }
    } else if (OPERATOR_START.has(ch)) {
      flushWord(i);
      continue;
    }
    if (ch === "#" && word === null) {
      const start = i;
      while (i < input.length && input[i] !== "\n") {
        i += 1;
      }
      tokens.push({ type: "comment", source: input.slice(start, i), start, end: i });
      continue;
    }
    if (word === null) {
      word = { start: i, end: null, segments: [], expansions: [], globs: [], source: "" };
    }

    if (ch === "'") {
      const segStart = i;
      i += 1;
      const contentStart = i;
      while (i < input.length && input[i] !== "'") {
        i += 1;
      }
      if (i >= input.length) {
        appendText("single", input.slice(contentStart), segStart + 1, input.length);
        findings.push(
          makeFinding(
            "single-quote-escaping",
            "high",
            "Unclosed single quote",
            input.slice(segStart),
            "A single quote opened here is never closed. The shell keeps reading for its pair, so the command is incomplete as written; it usually shows a continuation prompt.",
            "Close the quote. For a literal single quote inside a single-quoted argument, write '\\'' (end quote, backslash-escaped quote, reopen quote).",
            segStart,
            input.length,
            null,
          ),
        );
        i = input.length;
        continue;
      }
      const content = input.slice(contentStart, i);
      appendText("single", content, contentStart, i);
      // A backslash directly before the closing quote is literal. When the word
      // continues after the quote, the author almost certainly meant to escape it.
      if (content.endsWith("\\") && i + 1 < input.length && !isWordBreakAt(input, i + 1)) {
        findings.push(
          makeFinding(
            "single-quote-escaping",
            "high",
            "Backslash does not escape a quote inside single quotes",
            input.slice(segStart, i + 1),
            "Inside single quotes a backslash is an ordinary character. The quote after the backslash closes the string, and what follows is read as unquoted shell syntax; a later quote then opens a new string.",
            "Bridge the literal quote: 'It'\\''s fine' (close the single-quoted part, add a backslash-escaped quote, reopen it). Or use double quotes when there is nothing to expand.",
            segStart,
            i + 1,
            null,
          ),
        );
      }
      i += 1;
      continue;
    }

    if (ch === '"') {
      const segStart = i;
      i += 1;
      let closed = false;
      while (i < input.length) {
        const c = input[i];
        if (c === '"') {
          i += 1;
          closed = true;
          break;
        }
        if (c === "\\") {
          const next = input[i + 1];
          if (next === "$" || next === "`" || next === '"' || next === "\\") {
            appendText("double", next, i, i + 2);
            i += 2;
            continue;
          }
          if (next === "\n") {
            i += 2;
            continue;
          }
          appendText("double", "\\", i, i + 1);
          i += 1;
          continue;
        }
        if (c === "$") {
          const before = i;
          i = readDollar(input, i, "double", addExpansion, findings);
          if (i === before) {
            appendText("double", "$", before, before + 1);
            i = before + 1;
          }
          continue;
        }
        if (c === "`") {
          const end = readBacktick(input, i);
          if (end === -1) {
            addExpansion("double", "command", input.slice(i), i, input.length);
            findings.push(
              makeFinding("syntax", "high", "Unclosed backtick", input.slice(i), "A backtick substitution opened here is never closed, so the command is incomplete.", "Close it with a backtick, or rewrite it as $(command).", i, input.length, null),
            );
            i = input.length;
          } else {
            addExpansion("double", "command", input.slice(i, end), i, end);
            i = end;
          }
          continue;
        }
        appendText("double", c, i, i + 1);
        i += 1;
      }
      if (!closed) {
        findings.push(
          makeFinding("syntax", "high", "Unclosed double quote", input.slice(segStart), "A double quote opened here is never closed. The shell keeps reading for its pair, so the command is incomplete as written.", "Close the double quote, or escape an inner double quote as \\\".", segStart, input.length, null),
        );
      }
      continue;
    }

    if (ch === "\\") {
      const next = input[i + 1];
      if (next === "\n") {
        i += 2;
        continue;
      }
      if (next === undefined) {
        appendText("none", "\\", i, i + 1);
        i += 1;
        continue;
      }
      appendText("none", next, i, i + 2);
      i += 2;
      continue;
    }

    if (ch === "$") {
      const before = i;
      i = readDollar(input, i, "none", addExpansion, findings);
      if (i === before) {
        appendText("none", "$", before, before + 1);
        i = before + 1;
      }
      continue;
    }

    if (ch === "`") {
      const end = readBacktick(input, i);
      if (end === -1) {
        addExpansion("none", "command", input.slice(i), i, input.length);
        findings.push(
          makeFinding("syntax", "high", "Unclosed backtick", input.slice(i), "A backtick substitution opened here is never closed, so the command is incomplete.", "Close it with a backtick, or rewrite it as $(command).", i, input.length, null),
        );
        i = input.length;
      } else {
        addExpansion("none", "command", input.slice(i, end), i, end);
        i = end;
      }
      continue;
    }

    if (GLOB_CHARS.has(ch)) {
      word.globs.push({ char: ch, start: i });
    }
    appendText("none", ch, i, i + 1);
    i += 1;
  }
  flushWord(input.length);
  return { tokens, words, findings };
}

/**
 * Read a $ expansion at i and record it on the current word.
 *
 * :param input: The whole command.
 * :param i: The index of the dollar sign.
 * :param quote: "none" or "double" — the context around the expansion.
 * :param addExpansion: Callback that records an expansion on the current word.
 * :param findings: The findings list, for malformed expansions.
 * :param word: The current word (unused directly, kept for symmetry).
 * :return: The index after the expansion, or i when this is not an expansion.
 */
function readDollar(input, i, quote, addExpansion, findings) {
  const rest = input.slice(i);
  if (rest.startsWith("$((")) {
    const end = readArithmetic(input, i);
    if (end === -1) {
      addExpansion(quote, "arithmetic", rest, i, input.length);
      findings.push(
        makeFinding("syntax", "high", "Unclosed arithmetic expansion", input.slice(i), "An arithmetic expansion $(()) opened here is never closed, so the command is incomplete.", "Close it with )).", i, input.length, null),
      );
      return input.length;
    }
    addExpansion(quote, "arithmetic", input.slice(i, end), i, end);
    return end;
  }
  if (rest.startsWith("$(")) {
    const end = readCommandSubstitution(input, i);
    if (end === -1) {
      addExpansion(quote, "command", rest, i, input.length);
      findings.push(
        makeFinding("syntax", "high", "Unclosed command substitution", input.slice(i), "A command substitution $( opened here is never closed, so the command is incomplete.", "Close it with a matching ).", i, input.length, null),
      );
      return input.length;
    }
    addExpansion(quote, "command", input.slice(i, end), i, end);
    return end;
  }
  if (rest.startsWith("${")) {
    const end = readBraceExpansion(input, i);
    if (end === -1) {
      addExpansion(quote, "variable", rest, i, input.length);
      findings.push(
        makeFinding("syntax", "high", "Unclosed parameter expansion", input.slice(i), "A ${...} expansion opened here is never closed, so the command is incomplete.", "Close it with }.", i, input.length, null),
      );
      return input.length;
    }
    const source = input.slice(i, end);
    const inner = source.slice(2, -1);
    let kind = "variable";
    if (/^#/.test(inner)) {
      kind = "length";
    } else if (/^[@*]/.test(inner)) {
      kind = "positional-list";
    } else if (/^[0-9]/.test(inner)) {
      kind = "positional";
    } else if (!/^[A-Za-z_]/.test(inner)) {
      kind = "special";
    }
    addExpansion(quote, kind, source, i, end);
    return end;
  }
  if (rest.startsWith("$'")) {
    const end = readAnsiC(input, i);
    if (end === -1) {
      addExpansion(quote, "ansi", rest, i, input.length);
      findings.push(
        makeFinding("syntax", "high", "Unclosed ANSI-C quote", input.slice(i), "A bash $'...' literal opened here is never closed, so the command is incomplete.", "Close it with a single quote, or use ordinary single quotes.", i, input.length, null),
      );
      return input.length;
    }
    addExpansion(quote, "ansi", input.slice(i, end), i, end);
    return end;
  }
  if (rest.startsWith('$"')) {
    // Bash locale translation: behaves like a double-quoted string. Treat the rest as
    // an ordinary double-quoted region by returning i (the caller then sees `$` and
    // appends it literally, and the following quote opens a double-quoted segment).
    // To keep behaviour predictable we simply don't treat this as an expansion.
    return i;
  }
  const name = /^\$([A-Za-z_][A-Za-z0-9_]*)/.exec(rest);
  if (name) {
    addExpansion(quote, "variable", name[0], i, i + name[0].length);
    return i + name[0].length;
  }
  if (/^\$[0-9]/.test(rest)) {
    addExpansion(quote, "positional", rest.slice(0, 2), i, i + 2);
    return i + 2;
  }
  if (rest.startsWith("$@") || rest.startsWith("$*")) {
    addExpansion(quote, "positional-list", rest.slice(0, 2), i, i + 2);
    return i + 2;
  }
  if (/^\$[?#$!-]/.test(rest)) {
    addExpansion(quote, "special", rest.slice(0, 2), i, i + 2);
    return i + 2;
  }
  void findings;
  return i;
}

/**
 * Assign each word its role in a simple command, then add command-level findings.
 *
 * :param tokens: Tokens from lex().
 * :param words: Words from lex().
 * :return: {commands}, a list of simple commands, each an array of word objects.
 */
function classifyCommands(tokens, words) {
  const commands = [];
  let current = [];
  let atCommandStart = true;
  let expectRedirect = false;

  function endCommand() {
    if (current.length) {
      commands.push(current);
    }
    current = [];
    atCommandStart = true;
    expectRedirect = false;
  }

  for (const token of tokens) {
    if (token.type === "comment") {
      continue;
    }
    if (token.type === "operator") {
      if (token.control) {
        endCommand();
      } else if (token.redirect) {
        expectRedirect = true;
      }
      continue;
    }
    const word = words[token.wordIndex];
    if (expectRedirect) {
      word.role = "redirection-target";
      word.redirectTarget = true;
      expectRedirect = false;
      current.push(word);
      continue;
    }
    if (atCommandStart) {
      if (isAssignmentWord(word)) {
        word.role = "assignment";
        word.assignment = true;
        current.push(word);
        continue;
      }
      word.role = "command";
      word.command = true;
      atCommandStart = false;
      current.push(word);
      continue;
    }
    word.role = "argument";
    word.argument = true;
    current.push(word);
  }
  endCommand();
  return { commands };
}

/** Whether a literal word names a POSIX-style shell. */
function isShellName(word) {
  return word.literal && /^(?:.*\/)?(?:sh|bash|dash|zsh|ksh|ash)$/.test(word.value);
}

/** Whether a literal word is a shell -c flag, such as -c or -lc. */
function isDashC(word) {
  return word.literal && /^-[A-Za-z]*c[A-Za-z]*$/.test(word.value);
}

/**
 * Add findings about eval and shells that parse a command string a second time.
 *
 * :param commands: Simple commands from classifyCommands().
 * :param findings: The findings list to append to.
 */
function addCommandFindings(commands, findings) {
  for (const command of commands) {
    const commandWord = command.find((word) => word.command);
    if (commandWord && commandWord.literal && commandWord.value === "eval") {
      findings.push(
        makeFinding(
          "variables-and-metacharacters",
          "high",
          "eval parses its arguments a second time as shell code",
          commandWord.source,
          "eval joins its arguments and parses the result again as shell syntax. Any $var or $(...) in that string is evaluated as code, so a value containing ; or $() can become a new command. A program that builds this string should pass an argv array instead.",
          "Avoid eval. Run the command directly with explicit arguments (\"$var\"). If the command name really is dynamic, validate it against an allow-list and pass the rest as separate arguments. From a program, use spawn/subprocess-style argv arrays with shell: false.",
          commandWord.start,
          commandWord.end,
          commandWord.index,
        ),
      );
    }
    for (let k = 0; k + 2 < command.length; k += 1) {
      if (!isShellName(command[k]) || !isDashC(command[k + 1])) {
        continue;
      }
      const stringWord = command[k + 2];
      if (stringWord.expansions.length > 0) {
        findings.push(
          makeFinding(
            "variables-and-metacharacters",
            "high",
            "A shell -c command string is built from an expansion",
            stringWord.source,
            `${command[k].value} -c parses its command string with a second shell. The outer shell expands the value first, and the inner shell then reads the result as code: characters such as ; or $( ) in that value can start a new command.`,
            `Avoid the extra shell. Pass values as positional parameters: ${command[k].value} -c 'the command using "$1"' ${command[k].value} "$value". From a program, pass an argv array with shell: false instead.`,
            stringWord.start,
            stringWord.end,
            stringWord.index,
          ),
        );
      } else {
        findings.push(
          makeFinding(
            "variables-and-metacharacters",
            "info",
            "A shell -c command string is parsed by a second shell",
            stringWord.source,
            `${command[k].value} -c parses this fixed command string with another shell. This scanner does not look inside that string, so quoting problems inside it are not reported here.`,
            "Scan the inner command separately, or avoid the extra shell and run the command directly with explicit arguments.",
            stringWord.start,
            stringWord.end,
            stringWord.index,
          ),
        );
      }
    }
  }
}

/** Describe how the shell treats one word. */
function interpret(word) {
  if (word.role === "assignment") {
    return "Assignment value: in POSIX a plain NAME=value assignment is not split or globbed. Quote it anyway if the value contains spaces and will be reused.";
  }
  const exps = word.expansions;
  const isList = exps.some((e) => e.kind === "positional-list");
  if (isList) {
    const quotedList = exps.some((e) => e.kind === "positional-list" && e.quote === "double");
    const unquoted = exps.some((e) => e.quote === "none");
    if (quotedList && !unquoted) {
      if (exps.some((e) => e.kind === "positional-list" && e.quote === "double" && /^\$(?:\*|\{\*\})$/.test(e.source))) {
        return "One argument: the positional parameters joined by the first IFS character.";
      }
      return "Expands to the positional parameters as separate arguments, each kept whole.";
    }
    return "Unquoted positional parameters: field splitting and pathname expansion may produce zero or more arguments.";
  }
  if (exps.length > 0) {
    if (exps.some((e) => e.quote === "none")) {
      return "Unquoted expansion: field splitting and pathname expansion may turn this into zero or more arguments.";
    }
    if (exps.every((e) => e.kind === "arithmetic" || e.kind === "length")) {
      return "Numeric expansion: reads as a number; not split.";
    }
    return "One argument after expansion; quoting prevents field splitting and pathname expansion.";
  }
  if (word.globs.length > 0) {
    return "Unquoted glob pattern: may expand to matching file names before the command runs (or stay as written if nothing matches).";
  }
  if (word.role === "command") {
    return `Command word: the literal ${JSON.stringify(word.value)}.`;
  }
  if (word.role === "redirection-target") {
    return `Redirection target: the literal ${JSON.stringify(word.value)}.`;
  }
  return `One literal argument: ${JSON.stringify(word.value)}.`;
}

/**
 * Scan one POSIX sh/bash command line for quoting and argument-boundary risks.
 *
 * Never executes anything. The result is plain JSON and deterministic.
 *
 * :param command: The command line text to scan.
 * :return: {ok: true, command, summary, findings, words, tokens, notes} or a refusal
 *   {ok: false, reason, field}.
 */
export function scanCommand(command) {
  if (typeof command !== "string" || command.trim() === "") {
    return {
      ok: false,
      reason: "Enter a POSIX shell command to scan.",
      field: "command",
    };
  }
  if (command.length > MAX_COMMAND_LENGTH) {
    return {
      ok: false,
      reason: `That command is ${command.length} characters. The scanner handles up to ${MAX_COMMAND_LENGTH} characters at a time.`,
      field: "command",
    };
  }

  const { tokens, words, findings } = lex(command);
  if (words.length === 0) {
    return {
      ok: false,
      reason: "That input has no command word to scan. Enter a command such as: cp -- \"$src\" \"$dest\".",
      field: "command",
    };
  }
  const { commands } = classifyCommands(tokens, words);
  addCommandFindings(commands, findings);

  const seen = new Set();
  const unique = [];
  for (const finding of findings) {
    const key = `${finding.ruleId}|${finding.title}|${finding.start}|${finding.evidence}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(finding);
    }
  }

  // Word-level findings: quote the expansions, watch the globs.
  // Assignment words are exempt (POSIX does not split them); everything else is checked.
  for (const w of words) {
    if (w.assignment) {
      continue;
    }
    for (const exp of w.expansions) {
      if (exp.quote === "none") {
        if (exp.kind === "variable" || exp.kind === "positional") {
          unique.push(
            makeFinding(
              "variables-and-metacharacters",
              "medium",
              exp.kind === "positional" ? "Unquoted positional parameter" : "Unquoted variable expansion",
              exp.source,
              `${exp.source} is expanded unquoted. Its value is split on IFS (space, tab, newline) and may then be pathname-expanded, so one value can become several arguments or a glob.`,
              exp.kind === "positional" ? `Quote it: "${exp.source}".` : `Quote it: "${exp.source}" (or "\${name}" when the name runs into following text).`,
              exp.start,
              exp.end,
              w.index,
            ),
          );
        } else if (exp.kind === "positional-list") {
          unique.push(
            makeFinding(
              "variables-and-metacharacters",
              "medium",
              "Unquoted positional parameters",
              exp.source,
              `${exp.source} is expanded unquoted, so the shell splits it on IFS and may glob the pieces. Positional parameters that contain spaces or * do not survive.`,
              exp.source === "$@" || exp.source === "${@}"
                ? "Quote it: \"$@\" keeps each positional parameter as its own argument."
                : "Quote it: \"$@\" forwards the positional parameters unchanged. (\"$*\" joins them into one argument.)",
              exp.start,
              exp.end,
              w.index,
            ),
          );
        } else if (exp.kind === "command") {
          unique.push(
            makeFinding(
              "variables-and-metacharacters",
              "medium",
              "Unquoted command substitution",
              exp.source,
              `${exp.source} is expanded unquoted. The command's output is split on IFS and may be pathname-expanded, so its words can become several arguments or a glob.`,
              `Quote it: "${exp.source}". The command still runs; only substitute commands you trust.`,
              exp.start,
              exp.end,
              w.index,
            ),
          );
        }
      } else if (exp.quote === "double" && exp.kind === "positional-list" && /^\$(?:\*|\{\*\})$/.test(exp.source)) {
        unique.push(
          makeFinding(
            "variables-and-metacharacters",
            "info",
            "Quoted $* joins the positional parameters",
            exp.source,
            "In double quotes, $* becomes one argument: the positional parameters joined by the first character of IFS. Use \"$@\" when you mean to forward the arguments unchanged.",
            "Replace \"$*\" with \"$@\" unless you really want one joined string.",
            exp.start,
            exp.end,
            w.index,
          ),
        );
      }
    }
    if (w.globs.length > 0) {
      unique.push(
        makeFinding(
          "spaces-and-glob-chars",
          "low",
          "Unquoted glob pattern",
          w.source,
          `The unquoted glob character ${w.globs.map((g) => g.char).join(" ")} makes the shell replace this word with matching file names before the command runs (or leave it as written if nothing matches). That is fine if you mean the pattern; quote it if you mean the literal character.`,
          `Quote it: '${w.source}' or "${w.source}" if the pattern should stay literal.`,
          w.start,
          w.end,
          w.index,
        ),
      );
    }
  }

  // Scan the commands inside command substitutions too, and report their findings
  // against the same words. A substitution is still a small command line: an
  // unquoted $var or an eval inside it has the same problem there.
  for (const w of words) {
    for (const exp of w.expansions) {
      if (exp.kind !== "command") {
        continue;
      }
      const source = exp.source;
      let innerText = null;
      let offset = 0;
      if (source.startsWith("$(") && source.endsWith(")")) {
        innerText = source.slice(2, -1);
        offset = 2;
      } else if (source.startsWith("`") && source.endsWith("`")) {
        innerText = source.slice(1, -1);
        offset = 1;
      }
      if (innerText === null || innerText.trim() === "") {
        continue;
      }
      const inner = scanCommand(innerText);
      if (!inner.ok) {
        continue;
      }
      for (const finding of inner.findings) {
        unique.push({
          ...finding,
          message: `Inside the command substitution: ${finding.message}`,
          start: exp.start + offset + finding.start,
          end: exp.start + offset + finding.end,
          wordIndex: w.index,
          nested: true,
        });
      }
    }
  }

  // Sort: most serious first, then by position; then fill in the rule title and
  // the highest severity attached to each word.
  const rank = new Map(SEVERITIES.map((severity, index) => [severity, index]));
  unique.sort((a, b) => (rank.get(a.severity) - rank.get(b.severity)) || (a.start - b.start) || a.title.localeCompare(b.title));
  const counts = { high: 0, medium: 0, low: 0, info: 0 };
  for (const finding of unique) {
    finding.ruleTitle = RULE_TITLE.get(finding.ruleId) || "Rule";
    counts[finding.severity] += 1;
  }
  const highest = SEVERITIES.find((severity) => counts[severity] > 0) || "none";
  for (const w of words) {
    let wordHighest = "none";
    for (const severity of SEVERITIES) {
      // Word-level findings name their word. Findings from the lexer (an unclosed quote,
      // a backslash before a closing quote) name no word yet, so match them by position.
      const hits = unique.some((f) => f.severity === severity && (f.wordIndex === w.index || (f.wordIndex === null && f.start >= w.start && f.start < w.end)));
      if (hits) {
        wordHighest = severity;
        break;
      }
    }
    w.risk = wordHighest;
    w.interpretation = interpret(w);
  }

  return {
    ok: true,
    command,
    summary: {
      words: words.length,
      findings: unique.length,
      counts,
      highest,
      clean: unique.length === 0,
    },
    findings: unique,
    words: words.map((w) => ({
      index: w.index,
      role: w.role || "word",
      source: w.source,
      quoting: w.quoting,
      literal: w.literal,
      value: w.value,
      expansions: w.expansions.map((e) => ({ kind: e.kind, source: e.source, quote: e.quote })),
      globs: w.globs.map((g) => g.char),
      risk: w.risk,
      interpretation: w.interpretation,
    })),
    tokens: tokens.map((t) => ({ type: t.type, source: t.source })),
    notes: LIMITS,
  };
}

/**
 * Return the four-rule checklist, the pre-flight questions and the scanner's limits.
 *
 * :return: Plain JSON data for the assistant and other agent sites.
 */
export function getChecklist() {
  return {
    ok: true,
    title: "Four rules for safe shell arguments",
    attribution: "Adapted from the Shell Quoting & Argument-Safety Pack (Apache-2.0), authored for this project.",
    rules: RULES.map((rule) => ({
      id: rule.id,
      number: rule.number,
      title: rule.title,
      tagline: rule.tagline,
      principle: rule.principle,
      unsafeExample: rule.unsafeExample,
      safeExample: rule.safeExample,
    })),
    preflight: PREFLIGHT,
    limits: LIMITS,
  };
}

/**
 * Explain one of the four rules in detail.
 *
 * :param ruleId: One of RULE_IDS.
 * :return: {ok: true, rule, preflight, limits} or a refusal {ok: false, reason, field}.
 */
export function explainRule(ruleId) {
  const rule = typeof ruleId === "string" ? RULE_BY_ID.get(ruleId) : undefined;
  if (!rule) {
    return {
      ok: false,
      reason: `Unknown ruleId ${JSON.stringify(ruleId)}. Use one of: ${RULE_IDS.join(", ")}.`,
      field: "ruleId",
    };
  }
  return {
    ok: true,
    rule: { ...rule },
    preflight: PREFLIGHT,
    limits: LIMITS,
  };
}
