/**
 * Turns one element into a copy of another. Whatever is the same stays in place, so the focus, a
 * selection and running animations survive.
 */
export function morph(from: Element, to: Element): void {
  copyAttributes(from, to);
  // This part has a script of its own.
  if (from.hasAttribute("data-kept")) return;
  let place = from.firstChild;
  for (const wanted of [...to.childNodes]) {
    const found = findMatch(place, wanted);
    if (found === null) {
      from.insertBefore(document.importNode(wanted, true), place);
      continue;
    }
    // What stands before the match is gone from the new version.
    while (place !== null && place !== found) place = remove(place);
    if (found instanceof Element && wanted instanceof Element) morph(found, wanted);
    else if (found.nodeValue !== wanted.nodeValue) found.nodeValue = wanted.nodeValue;
    place = found.nextSibling;
  }
  while (place !== null) place = remove(place);
}

/** Copies the attributes. `open` stays as the reader left it, and a `tabindex` of the script stays. */
function copyAttributes(from: Element, to: Element): void {
  for (const { name } of [...from.attributes]) {
    if (name === "open" || name === "tabindex") continue;
    if (!to.hasAttribute(name)) from.removeAttribute(name);
  }
  for (const { name, value } of to.attributes) {
    if (name !== "open" && from.getAttribute(name) !== value) from.setAttribute(name, value);
  }
}

/** The next node that can become the wanted one. One with a name of its own only takes a namesake. */
function findMatch(place: ChildNode | null, wanted: ChildNode): ChildNode | null {
  for (let node = place; node !== null; node = node.nextSibling) {
    if (node.nodeName === wanted.nodeName && nameOf(node) === nameOf(wanted)) return node;
    // One text is as good as another, so a search for it would only throw elements away.
    if (!(wanted instanceof Element)) return null;
  }
  return null;
}

function nameOf(node: ChildNode): string {
  if (!(node instanceof Element)) return "";
  const names = ["id", "data-node", "data-panel", "aria-labelledby"];
  return names
    .map((name) => node.getAttribute(name) ?? "")
    .join(" ")
    .trim();
}

function remove(node: ChildNode): ChildNode | null {
  const next = node.nextSibling;
  node.remove();
  return next;
}
