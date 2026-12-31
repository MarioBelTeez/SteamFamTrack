import { Children, Fragment, isValidElement, type ReactNode } from "react";

const ATTRIBUTES: Record<string, string> = { className: "class" };
/** SVG names these in camelCase; every other attribute is written with dashes. */
const KEEP = new Set([
  "viewBox",
  "patternUnits",
  "patternTransform",
  "preserveAspectRatio",
  "tableValues",
]);

const escape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

/** Drawn JSX as SVG text, for turning it into a picture. Only plain components without hooks. */
export function svgText(node: ReactNode): string {
  if (Array.isArray(node)) return node.map(svgText).join("");
  if (typeof node === "string" || typeof node === "number") return escape(String(node));
  if (!isValidElement<Record<string, unknown>>(node)) return "";
  const { type, props } = node;
  const children = props.children as ReactNode;
  if (type === Fragment) return svgText(Children.toArray(children));
  if (typeof type === "function") {
    return svgText((type as (p: unknown) => ReactNode)(props));
  }
  const attributes = Object.entries(props)
    .filter(([name, value]) => name !== "children" && value !== undefined && value !== null)
    .map(([name, value]) => {
      const written =
        ATTRIBUTES[name] ??
        (KEEP.has(name) || name.includes("-")
          ? name
          : name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`));
      return ` ${written}="${escape(String(value))}"`;
    })
    .join("");
  return `<${String(type)}${attributes}>${svgText(Children.toArray(children))}</${String(type)}>`;
}
