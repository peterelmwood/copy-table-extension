import { createRuntimeMetadataAdapter, type RuntimeMetadataAdapter } from "../browser/runtime";
import {
  createShortcutAdapter,
  type ShortcutAdapter,
  type ShortcutState
} from "../browser/shortcuts";

const SHORTCUT_PURPOSE = " to copy the table you're working in as CSV.";

/**
 * Firefox reports shortcuts in manifest notation. `MacCtrl` is the Control
 * key on macOS, so show the key's own name instead.
 */
export function displayKeys(keys: string): string {
  return keys
    .split("+")
    .map((key) => (key === "MacCtrl" ? "Control" : key))
    .join("+");
}

/** Shows the current shortcut. An `unknown` state keeps the neutral text in the markup. */
export function renderShortcut(popupDocument: Document, state: ShortcutState): void {
  const usage = popupDocument.querySelector("#shortcut-usage");
  if (usage === null || state.status === "unknown") {
    return;
  }

  if (state.status === "unset") {
    usage.textContent =
      "No keyboard shortcut is set for copying as CSV. Set one to copy without opening a menu.";
    return;
  }

  const keys = popupDocument.createElement("kbd");
  keys.id = "shortcut-keys";
  keys.textContent = displayKeys(state.keys);
  usage.replaceChildren("Or press ", keys, SHORTCUT_PURPOSE);
}

/**
 * Offers a button to Firefox's Manage Extension Shortcuts page where the browser
 * can open it, and the written path to it otherwise or if opening it fails.
 */
function wireShortcutSettings(popupDocument: Document, shortcuts: ShortcutAdapter): void {
  const button = popupDocument.querySelector<HTMLButtonElement>("#change-shortcut");
  const path = popupDocument.querySelector<HTMLElement>("#shortcut-settings-path");
  const openSettings = shortcuts.openSettings;
  if (button === null || path === null || openSettings === null) {
    return;
  }

  button.hidden = false;
  path.hidden = true;
  button.addEventListener("click", () => {
    openSettings().catch(() => {
      button.hidden = true;
      path.hidden = false;
    });
  });
}

export async function initializePopup(
  popupDocument: Document,
  runtimeMetadata: RuntimeMetadataAdapter,
  closePopup: () => void,
  shortcuts?: ShortcutAdapter
): Promise<void> {
  const versionElement = popupDocument.querySelector("#extension-version");
  const closeButton = popupDocument.querySelector<HTMLButtonElement>("#close-popup");

  if (versionElement !== null) {
    versionElement.textContent = runtimeMetadata.getVersion();
  }

  if (closeButton !== null) {
    closeButton.addEventListener("click", closePopup);
  }

  if (shortcuts === undefined) {
    return;
  }

  // Everything above is in place before the asynchronous lookup starts.
  wireShortcutSettings(popupDocument, shortcuts);
  renderShortcut(popupDocument, await shortcuts.getShortcut());
}

if (typeof browser !== "undefined") {
  void initializePopup(
    document,
    createRuntimeMetadataAdapter(browser.runtime),
    () => window.close(),
    createShortcutAdapter(browser.commands)
  );
}
