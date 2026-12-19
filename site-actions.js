// Registers this website's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
//
// All three actions are read-only and call the same pure functions the page uses
// (shell-safety.js). Nothing here touches the DOM, so the action bridge for other
// agent sites can reuse these definitions unchanged.

import { RULE_IDS, explainRule, getChecklist, scanCommand } from "./shell-safety.js";

/**
 * Describes the site's operations as actions the agents can call.
 *
 * There are no writes and no irreversible actions on this site: scanning a command
 * changes nothing, and the assistant never runs the command.
 */
export class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    for (const definition of SiteActions.definitions()) {
      actions.register(definition);
    }
  }

  /**
   * The three action definitions, reused by bridge/bridge-actions.js with a bridge
   * availability and caller list.
   *
   * :return: A new array of fresh action definitions.
   */
  static definitions() {
    return [SiteActions.scanAction(), SiteActions.checklistAction(), SiteActions.explainAction()];
  }

  /** Describe scan_command: a pure read over one command line. */
  static scanAction() {
    return {
      name: "scan_command",
      description:
        "Statically scan one POSIX sh/bash command line for quoting and argument-boundary risks. Returns ok, summary, findings (ruleId, severity, title, evidence, message, fix) and words: how the shell would split and expand each argument. Call it whenever the visitor pastes or describes a command to check. It never executes anything. A clean result means the four rules found nothing in this text; it does not prove the command is safe. Refuses empty input and input over 4000 characters. Use website_get_checklist or website_explain_rule for the rules themselves.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["command"],
        properties: {
          command: {
            type: "string",
            minLength: 1,
            maxLength: 4000,
            description: "One POSIX sh/bash command line, exactly as the visitor would type it, quotes included. Up to 4000 characters.",
          },
        },
      },
      execute: SiteActions.scan,
    };
  }

  /** Return the scanner's result for one command line. */
  static scan(args) {
    return scanCommand(args.command);
  }

  /** Describe get_checklist: a read of the four rules, the pre-flight list and limits. */
  static checklistAction() {
    return {
      name: "get_checklist",
      description:
        "Return the four quoting and argument-safety rules (id, title, principle, unsafe and safe example), the pre-flight checklist, and the scanner's limits. Call it when the visitor asks for the checklist, for the rules in general, or what the scanner checks. Read-only; changes nothing.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {},
      },
      execute: SiteActions.checklist,
    };
  }

  /** Return the four-rule checklist. */
  static checklist() {
    return getChecklist();
  }

  /** Describe explain_rule: a read of one rule in detail. */
  static explainAction() {
    return {
      name: "explain_rule",
      description:
        "Explain one of the four rules in detail: the principle, why it matters, an unsafe and a safe example, how the scanner checks it and how to fix it. Call it when the visitor asks about a named rule, or when a scan finding cites a ruleId. Get valid ids from website_get_checklist. Read-only; changes nothing.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["ruleId"],
        properties: {
          ruleId: {
            type: "string",
            enum: [...RULE_IDS],
            description: "Rule id from website_get_checklist: single-quote-escaping, spaces-and-glob-chars, variables-and-metacharacters, or argv-arrays-over-shell-strings.",
          },
        },
      },
      execute: SiteActions.explain,
    };
  }

  /** Return one rule's full explanation. */
  static explain(args) {
    return explainRule(args.ruleId);
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
