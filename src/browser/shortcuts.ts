import { COPY_TABLE_CSV_COMMAND } from "./commands";

/** The parts of Firefox's `commands` API the popup reads. Neither needs a permission. */
export interface BrowserCommandsApi {
  getAll(): Promise<ReadonlyArray<{ name?: string; shortcut?: string }>>;
  /** Missing in browsers without it (Chrome, older Firefox releases). */
  openShortcutSettings?: () => Promise<void>;
}

/**
 * What the popup can say about a command's key combination:
 * - `set`: the combination Firefox currently binds, exactly as Firefox reports it;
 * - `unset`: the command exists but has no combination, for example after a
 *   conflict with another extension or after the user cleared it;
 * - `unknown`: the lookup failed or the command is missing, so nothing is claimed.
 */
export type ShortcutState =
  { status: "set"; keys: string } | { status: "unset" } | { status: "unknown" };

export interface ShortcutAdapter {
  getShortcut(): Promise<ShortcutState>;
  /** Opens Manage Extension Shortcuts, or is `null` where the browser can't. */
  openSettings: (() => Promise<void>) | null;
}

export function createShortcutAdapter(
  commands: BrowserCommandsApi,
  commandName: string = COPY_TABLE_CSV_COMMAND
): ShortcutAdapter {
  const openShortcutSettings = commands.openShortcutSettings;

  return {
    async getShortcut() {
      let registered: ReadonlyArray<{ name?: string; shortcut?: string }>;
      try {
        registered = await commands.getAll();
      } catch {
        return { status: "unknown" };
      }

      const command = registered.find((candidate) => candidate.name === commandName);
      if (command === undefined) {
        return { status: "unknown" };
      }
      const keys = command.shortcut?.trim() ?? "";
      return keys === "" ? { status: "unset" } : { status: "set", keys };
    },
    openSettings:
      typeof openShortcutSettings === "function" ? () => openShortcutSettings.call(commands) : null
  };
}
