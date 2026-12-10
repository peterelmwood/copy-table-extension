import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { COPY_AS_MENU_ITEMS } from "../../src/browser/context-menu";
import type { ShortcutAdapter, ShortcutState } from "../../src/browser/shortcuts";
import { COPY_FORMATS } from "../../src/table/model";

const popupPath = resolve(import.meta.dirname, "../../src/popup/index.html");
const popupStylePath = resolve(import.meta.dirname, "../../src/popup/popup.css");
const originalDocument = document.documentElement.innerHTML;

function loadPopupMarkup(): void {
  const popupDocument = new DOMParser().parseFromString(
    readFileSync(popupPath, "utf8"),
    "text/html"
  );

  document.head.innerHTML = popupDocument.head.innerHTML;
  document.body.innerHTML = popupDocument.body.innerHTML;
}

function loadPopupStyles(): void {
  const styles = document.createElement("style");

  styles.textContent = readFileSync(popupStylePath, "utf8");
  document.head.append(styles);
}

/** The loaded style rule whose selector list includes `selector`. */
function styleRuleFor(selector: string): CSSStyleRule | undefined {
  return Array.from(document.styleSheets)
    .flatMap((styleSheet) => Array.from(styleSheet.cssRules))
    .find(
      (rule): rule is CSSStyleRule =>
        rule instanceof CSSStyleRule &&
        rule.selectorText
          .split(",")
          .map((part) => part.trim())
          .includes(selector)
    );
}

function normalizedText(element: Element | null | undefined): string {
  return (element?.textContent ?? "").replace(/\s+/g, " ").trim();
}

afterEach(() => {
  document.documentElement.innerHTML = originalDocument;
});

describe("popup readiness surface", () => {
  it("identifies Copy Table with a semantic ready state and no placeholder copy", () => {
    loadPopupMarkup();

    const main = document.querySelector("main[aria-labelledby='popup-title']");
    const title = document.querySelector("h1#popup-title");
    const readiness = document.querySelector("[role='status']");
    const popupText = normalizedText(main);

    expect(main).not.toBeNull();
    expect(title?.textContent).toBe("Copy Table");
    expect(readiness?.textContent).toBe("Ready");
    expect(readiness?.getAttribute("aria-live")).toBe("polite");
    expect(popupText).not.toContain("coming in a later feature");
    expect(popupText).not.toContain("Firefox foundation");
  });

  it("explains how to copy using the context menu's own labels", () => {
    loadPopupMarkup();

    const usageRegion = document.querySelector("section[aria-labelledby='usage-title']");
    const usageText = normalizedText(usageRegion);
    const parentItem = COPY_AS_MENU_ITEMS.find((item) => !("parentId" in item));
    const formatItems = COPY_AS_MENU_ITEMS.filter((item) => "parentId" in item);
    const formatList = usageRegion?.querySelector("ul");
    const listedFormats = Array.from(
      formatList?.querySelectorAll(":scope > li > strong") ?? []
    ).map((element) => element.textContent);

    expect(usageRegion).not.toBeNull();
    expect(parentItem).toBeDefined();
    expect(usageText).toContain("Right-click a table cell");
    expect(usageText).toContain(parentItem?.title);
    expect(formatItems).toHaveLength(COPY_FORMATS.length);
    expect(listedFormats).toEqual(formatItems.map((item) => item.title));

    // The subtitle states the number of formats in words; keep it in step.
    const countWords = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight"];
    expect(normalizedText(document.querySelector(".product-context"))).toContain(
      `${countWords[formatItems.length]} formats`
    );

    for (const item of formatItems) {
      expect(usageText).toContain(item.title);
    }
  });

  it("states the key limits and the rich HTML paste behaviour", () => {
    loadPopupMarkup();

    const usageText = normalizedText(document.querySelector("#usage-region"));

    // ARIA tables and grids are copied too (issue #19); cross-origin frames are not.
    expect(usageText).toContain("HTML tables and ARIA tables or grids");
    expect(usageText).not.toContain("semantic <table> elements only");
    expect(usageText).toContain("cross-origin frames");
    expect(usageText).toContain("pastes as a formatted table in spreadsheets, documents and email");
  });

  it("renders the installed version through an injected runtime metadata adapter", async () => {
    loadPopupMarkup();
    const popupModule = (await import("../../src/popup/popup")) as Partial<{
      initializePopup: (
        document: Document,
        runtimeMetadata: { getVersion(): string },
        closePopup: () => void
      ) => void;
    }>;

    expect(popupModule.initializePopup).toBeTypeOf("function");

    popupModule.initializePopup?.(
      document,
      {
        getVersion: () => "1.2.3"
      },
      () => undefined
    );

    expect(document.querySelector("#extension-version")?.textContent).toBe("1.2.3");
  });

  it("closes through an explicit keyboard-focusable control without making readiness a tab stop", async () => {
    loadPopupMarkup();
    loadPopupStyles();

    const readinessRegion = document.querySelector<HTMLElement>("#readiness-region");
    const closeButton = document.querySelector<HTMLButtonElement>("#close-popup");
    const popupModule = (await import("../../src/popup/popup")) as Partial<{
      initializePopup: (
        document: Document,
        runtimeMetadata: { getVersion(): string },
        closePopup: () => void
      ) => void;
    }>;
    let closeRequests = 0;

    expect(readinessRegion).not.toBeNull();
    expect(readinessRegion?.hasAttribute("tabindex")).toBe(false);
    expect(closeButton?.textContent).toBe("Close");

    popupModule.initializePopup?.(document, { getVersion: () => "1.2.3" }, () => {
      closeRequests += 1;
    });

    closeButton?.focus();

    expect(document.activeElement).toBe(closeButton);

    closeButton?.click();

    expect(closeRequests).toBe(1);

    const focusVisibleRule = styleRuleFor("#close-popup:focus-visible");

    expect(focusVisibleRule?.style.getPropertyValue("outline")).toBe("3px solid var(--ct-focus)");
    expect(focusVisibleRule?.style.getPropertyValue("outline-offset")).toBe("2px");
  });

  describe("keyboard shortcut", () => {
    type InitializePopup = (
      document: Document,
      runtimeMetadata: { getVersion(): string },
      closePopup: () => void,
      shortcuts?: ShortcutAdapter
    ) => Promise<void>;

    async function initialize(shortcuts: ShortcutAdapter): Promise<void> {
      const { initializePopup } = (await import("../../src/popup/popup")) as {
        initializePopup: InitializePopup;
      };
      await initializePopup(document, { getVersion: () => "1.2.3" }, () => undefined, shortcuts);
    }

    function adapter(state: ShortcutState, openSettings: (() => Promise<void>) | null = null) {
      return { getShortcut: async () => state, openSettings };
    }

    it("shows a neutral shortcut line before the lookup finishes", () => {
      loadPopupMarkup();

      expect(normalizedText(document.querySelector("#shortcut-usage"))).toBe(
        "Or use the keyboard shortcut to copy the table you're working in as CSV."
      );
      expect(document.querySelector("#shortcut-keys")).toBeNull();
      expect(document.querySelector<HTMLElement>("#change-shortcut")?.hidden).toBe(true);
      expect(normalizedText(document.querySelector("#shortcut-settings-path"))).toContain(
        "about:addons → ⚙ → Manage Extension Shortcuts"
      );
    });

    it("shows the currently bound combination in a kbd element", async () => {
      loadPopupMarkup();

      await initialize(adapter({ status: "set", keys: "Alt+Shift+C" }));

      const keys = document.querySelector("#shortcut-keys");
      expect(keys?.tagName).toBe("KBD");
      expect(keys?.textContent).toBe("Alt+Shift+C");
      expect(normalizedText(document.querySelector("#shortcut-usage"))).toBe(
        "Or press Alt+Shift+C to copy the table you're working in as CSV."
      );
    });

    it("names the macOS Control key instead of Firefox's MacCtrl notation", async () => {
      loadPopupMarkup();

      await initialize(adapter({ status: "set", keys: "MacCtrl+Shift+C" }));

      expect(document.querySelector("#shortcut-keys")?.textContent).toBe("Control+Shift+C");
    });

    it("says when no shortcut is set", async () => {
      loadPopupMarkup();

      await initialize(adapter({ status: "unset" }));

      expect(normalizedText(document.querySelector("#shortcut-usage"))).toBe(
        "No keyboard shortcut is set for copying as CSV. Set one to copy without opening a menu."
      );
    });

    it("keeps the neutral line, version and Close button when the lookup fails", async () => {
      loadPopupMarkup();

      await initialize(adapter({ status: "unknown" }));

      expect(normalizedText(document.querySelector("#shortcut-usage"))).toBe(
        "Or use the keyboard shortcut to copy the table you're working in as CSV."
      );
      expect(document.querySelector("#extension-version")?.textContent).toBe("1.2.3");
      expect(document.querySelector("#close-popup")).not.toBeNull();
    });

    it("offers a keyboard-reachable Change shortcut button that opens the settings", async () => {
      loadPopupMarkup();
      loadPopupStyles();
      let opened = 0;

      await initialize(
        adapter({ status: "set", keys: "Alt+Shift+C" }, async () => {
          opened += 1;
        })
      );

      const button = document.querySelector<HTMLButtonElement>("#change-shortcut");
      expect(button?.hidden).toBe(false);
      expect(button?.type).toBe("button");
      expect(document.querySelector<HTMLElement>("#shortcut-settings-path")?.hidden).toBe(true);

      button?.focus();
      expect(document.activeElement).toBe(button);
      expect(
        styleRuleFor("#change-shortcut:focus-visible")?.style.getPropertyValue("outline")
      ).toBe("3px solid var(--ct-focus)");
      button?.click();
      expect(opened).toBe(1);
    });

    it("falls back to the written settings path when opening them fails", async () => {
      loadPopupMarkup();

      await initialize(
        adapter({ status: "set", keys: "Alt+Shift+C" }, async () =>
          Promise.reject(new Error("not allowed"))
        )
      );

      document.querySelector<HTMLButtonElement>("#change-shortcut")?.click();
      await new Promise((settle) => setTimeout(settle, 0));

      expect(document.querySelector<HTMLElement>("#change-shortcut")?.hidden).toBe(true);
      expect(document.querySelector<HTMLElement>("#shortcut-settings-path")?.hidden).toBe(false);
    });
  });
});
