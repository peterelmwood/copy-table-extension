import { describe, expect, it, vi } from "vitest";
import { COPY_TABLE_CSV_COMMAND } from "../../src/browser/commands";
import { createShortcutAdapter } from "../../src/browser/shortcuts";

function commandsApi(
  commands: ReadonlyArray<{ name?: string; shortcut?: string }>,
  openShortcutSettings?: () => Promise<void>
) {
  return {
    getAll: vi.fn(async () => commands),
    ...(openShortcutSettings === undefined ? {} : { openShortcutSettings })
  };
}

describe("keyboard shortcut adapter", () => {
  it("reads the copy-table-csv command's current shortcut", async () => {
    const adapter = createShortcutAdapter(
      commandsApi([
        { name: "_execute_action", shortcut: "Alt+Shift+T" },
        { name: COPY_TABLE_CSV_COMMAND, shortcut: "Ctrl+Alt+K" }
      ])
    );

    await expect(adapter.getShortcut()).resolves.toEqual({ status: "set", keys: "Ctrl+Alt+K" });
  });

  it.each([
    ["an empty shortcut", ""],
    ["a blank shortcut", "  "],
    ["no shortcut field", undefined]
  ])("reports no shortcut for %s", async (_case, shortcut) => {
    const adapter = createShortcutAdapter(
      commandsApi([
        { name: COPY_TABLE_CSV_COMMAND, ...(shortcut === undefined ? {} : { shortcut }) }
      ])
    );

    await expect(adapter.getShortcut()).resolves.toEqual({ status: "unset" });
  });

  it("claims nothing when the command is missing or the lookup fails", async () => {
    await expect(
      createShortcutAdapter(commandsApi([{ name: "other", shortcut: "Alt+X" }])).getShortcut()
    ).resolves.toEqual({ status: "unknown" });

    const failing = {
      getAll: vi.fn(async () => Promise.reject(new Error("commands unavailable")))
    };
    await expect(createShortcutAdapter(failing).getShortcut()).resolves.toEqual({
      status: "unknown"
    });
  });

  it("opens Manage Extension Shortcuts only where the browser offers it", async () => {
    const openShortcutSettings = vi.fn(async () => undefined);
    const withSettings = createShortcutAdapter(commandsApi([], openShortcutSettings));

    expect(withSettings.openSettings).toBeTypeOf("function");
    await withSettings.openSettings?.();
    expect(openShortcutSettings).toHaveBeenCalledTimes(1);

    expect(createShortcutAdapter(commandsApi([])).openSettings).toBeNull();
  });
});
