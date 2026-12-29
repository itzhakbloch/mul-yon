import test from "node:test";
import assert from "node:assert/strict";
import { trapDialogTabFocus, getFocusableDialogElements } from "../public/src/core/app/dialog-a11y.js";

function makeEl({ tag = "button", hidden = false, attrs = {}, inert = false } = {}) {
  return {
    tagName: tag.toUpperCase(),
    hidden,
    inert,
    attributes: { ...attrs },
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attributes, name) ? this.attributes[name] : null; },
    focusCalled: 0,
    focus() { this.focusCalled += 1; globalThis.document.activeElement = this; },
    closest(sel) {
      if (sel === "[inert]") return this.inert ? this : null;
      return null;
    }
  };
}

test("trapDialogTabFocus wraps Tab within an aria-modal dialog root", () => {
  const prevDocument = globalThis.document;
  try {
    const first = makeEl({ tag: "button" });
    const last = makeEl({ tag: "button" });
    const root = {
      hidden: false,
      querySelectorAll() { return [first, last]; },
      contains(el) { return el === first || el === last; },
      ownerDocument: { activeElement: last }
    };
    globalThis.document = { activeElement: last };

    let prevented = 0;
    const event = { key: "Tab", shiftKey: false, preventDefault() { prevented += 1; } };
    const handled = trapDialogTabFocus(event, root);

    assert.equal(handled, true);
    assert.equal(prevented, 1);
    assert.equal(first.focusCalled, 1);
  } finally {
    if (prevDocument === undefined) delete globalThis.document;
    else globalThis.document = prevDocument;
  }
});

test("trapDialogTabFocus wraps Shift+Tab and ignores hidden roots", () => {
  const prevDocument = globalThis.document;
  try {
    const first = makeEl({ tag: "button" });
    const last = makeEl({ tag: "button" });
    const root = {
      hidden: false,
      querySelectorAll() { return [first, last]; },
      contains(el) { return el === first || el === last; },
      ownerDocument: { activeElement: first }
    };
    globalThis.document = { activeElement: first };

    let prevented = 0;
    const event = { key: "Tab", shiftKey: true, preventDefault() { prevented += 1; } };
    const handled = trapDialogTabFocus(event, root);
    assert.equal(handled, true);
    assert.equal(prevented, 1);
    assert.equal(last.focusCalled, 1);

    const hiddenRoot = { ...root, hidden: true };
    const notHandled = trapDialogTabFocus({ key: "Tab", shiftKey: false, preventDefault() {} }, hiddenRoot);
    assert.equal(notHandled, false);
  } finally {
    if (prevDocument === undefined) delete globalThis.document;
    else globalThis.document = prevDocument;
  }
});

test("getFocusableDialogElements skips hidden/inert/aria-hidden elements", () => {
  const visible = makeEl({ tag: "button" });
  const hidden = makeEl({ tag: "button", hidden: true });
  const ariaHidden = makeEl({ tag: "button", attrs: { "aria-hidden": "true" } });
  const inertEl = makeEl({ tag: "button", inert: true });
  const root = { querySelectorAll() { return [hidden, ariaHidden, inertEl, visible]; } };
  const result = getFocusableDialogElements(root);
  assert.deepEqual(result, [visible]);
});
