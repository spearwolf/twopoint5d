// The stylesheet rule behind the cursor a `PanControl2D` shows while it pans: the rule of one
// cursor value, retained at `Stylesheets` in the root the control names and given back there, the
// class that rule answers to, and the element that carries the class while the cursor is hidden.
// When the cursor hides and comes back is the control's to decide. This module is not in
// `public-api.ts`: only `PanControl2D.ts` reaches it.

import {Stylesheets} from '../display/Stylesheets.js';

// the rule name is taken from the cursor value, so that controls with different cursors get
// rules of their own. Every character outside [a-zA-Z0-9-] is written as _<hex>_ — "_" as well —
// which keeps the encoding injective: url(a.png) and url(a-png) never share a rule
const cursorRuleName = (cursor: string): string =>
  `PanControl2D-${cursor.replace(/[^a-zA-Z0-9-]/g, (ch) => `_${ch.charCodeAt(0).toString(16)}_`)}`;

// The root a cursor rule is retained for and given back to: the shadow root or the document that
// the styleSheetRoot stands for at the retain, pinned down as that shadow root or the head of that
// document. Stylesheets looks the sheet up from where the root sits at each call, and an element
// that moves between the retain and the release would lead the release to another sheet
function pinnedRootOf(root: HTMLElement | ShadowRoot): HTMLElement | ShadowRoot {
  const node = root.getRootNode();
  // by property, not by instanceof, so a shadow root of another realm passes as well
  if ('host' in node && 'adoptedStyleSheets' in node) return node as ShadowRoot;
  return root.ownerDocument.head;
}

/** @internal */
export class PanCursorRule {
  readonly #styleSheetRoot: HTMLElement | ShadowRoot;
  #className?: string;
  // the rule this control currently holds at Stylesheets, given back when it moves on or is disposed
  #ruleName?: string;
  // the root that rule was retained for, and the one it goes back to
  #ruleRoot?: HTMLElement | ShadowRoot;

  /** The element that carries the class while the cursor is hidden; the control names it after its first rule stands. */
  target?: HTMLElement;

  constructor(styleSheetRoot: HTMLElement | ShadowRoot) {
    this.#styleSheetRoot = styleSheetRoot;
  }

  /** The class of the rule held now; `undefined` until a `retain()` has gone through. */
  get className(): string | undefined {
    return this.#className;
  }

  /**
   * Moves onto the rule of `cursor`, a value the control checked: retains it in the root the
   * `styleSheetRoot` stands for now, puts its class on `target` in place of the previous one when
   * `hidden` — the target carries the class while the cursor is hidden —, then gives the previous
   * rule back. A `retainRule()` that throws leaves everything as it was.
   */
  retain(cursor: string, hidden: boolean): void {
    const ruleName = cursorRuleName(cursor);
    const ruleRoot = pinnedRootOf(this.#styleSheetRoot);
    const className = Stylesheets.retainRule(ruleName, `cursor: ${cursor}`, ruleRoot);

    // the fields change only after retainRule(): one that throws leaves the control on the rule
    // it holds, and that rule is still the one dispose() gives back
    const prevClass = this.#className;
    const prevRuleName = this.#ruleName;
    const prevRuleRoot = this.#ruleRoot;
    this.#ruleName = ruleName;
    this.#ruleRoot = ruleRoot;
    this.#className = className;

    // the target carries the old class while the cursor is hidden; left there, the restore
    // would take off the new one and the old one would stay for good
    const target = this.target;
    if (hidden && target && prevClass !== className) {
      if (prevClass) target.classList.remove(prevClass);
      target.classList.add(className);
    }

    // the new rule is taken before the old one is given back: '' and 'auto' share a rule, and
    // the other way round it would leave the sheet only to be put there again at once
    if (prevRuleName != null && prevRuleRoot != null) {
      Stylesheets.releaseRule(prevRuleName, prevRuleRoot);
    }
  }

  /** Puts the class on `target`, as the cursor hides. */
  putOnTarget(): void {
    if (this.#className && this.target) this.target.classList.add(this.#className);
  }

  /** Takes the class off `target`, as the cursor comes back. */
  takeOffTarget(): void {
    if (this.#className && this.target) this.target.classList.remove(this.#className);
  }

  /** Gives the rule back to the root it was retained for and holds none afterwards; a second call does nothing. */
  release(): void {
    if (this.#ruleName != null && this.#ruleRoot != null) {
      Stylesheets.releaseRule(this.#ruleName, this.#ruleRoot);
      this.#ruleName = undefined;
      this.#ruleRoot = undefined;
    }
  }
}
