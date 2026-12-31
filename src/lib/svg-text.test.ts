import assert from "node:assert/strict";
import { test } from "node:test";
import { Fragment, createElement as h } from "react";
import { svgText } from "./svg-text.ts";

test("writes drawn JSX as SVG", () => {
  const Dot = ({ r }: { r: number }) => h("circle", { r, strokeWidth: 2 });
  assert.equal(
    svgText(h("svg", { viewBox: "0 0 9 9" }, null, false, h(Fragment, null, h(Dot, { r: 3 }), [h("g", { key: "a" })]))),
    '<svg viewBox="0 0 9 9"><circle r="3" stroke-width="2"></circle><g></g></svg>'
  );
});

test("nothing can break out of an attribute or a text", () => {
  assert.equal(svgText(h("text", { fill: '"><x' }, "<b>&")), '<text fill="&quot;>&lt;x">&lt;b>&amp;</text>');
});
