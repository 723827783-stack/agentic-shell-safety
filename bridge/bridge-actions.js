// The actions this site shares with other agent sites, through its action bridge.
// The build names this file in bridge/agent-manifest.json. When another site's assistant
// calls this network, the bridge loads this module in a hidden frame on this site's
// origin. It has no page and reads no page state.
//
// The three actions are the same pure functions the page uses: they read only public
// data (a command the caller sends, and the site's four rules). They are safe to share
// with every site, so callerOrigins is ["*"]. Nothing here writes or runs a command.

import { SiteActions } from "../site-actions.js";

/**
 * Shares this site's three read-only actions with any agent site that calls its network.
 */
class BridgeActions {
  /** Every origin: these reads return only public data and read no page state. */
  static EVERY_SITE = ["*"];

  /**
   * Register the shared reads with the bridge's action registry.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    for (const definition of SiteActions.definitions()) {
      actions.register({
        ...definition,
        availability: "bridge",
        callerOrigins: BridgeActions.EVERY_SITE,
      });
    }
  }
}

// The bridge calls the module's registerActions export.
export const registerActions = BridgeActions.registerActions;
