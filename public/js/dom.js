// Content only ever becomes text nodes or attributes, so it can never inject HTML.
export function h(tagName, props = {}, ...children) {
  const element = document.createElement(tagName);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith("on")) element.addEventListener(name.slice(2), value);
    else if (name === "key") element.dataset.key = value;
    else if (name === "value") element.value = value;
    else element.setAttribute(name, value === true ? "" : value);
  }
  element.append(...children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false));
  return element;
}

const ICONS = {
  check: "M5 12.5l4.5 4.5L19 7.5",
  up: "M12 19V5M6 11l6-6 6 6",
  down: "M12 5v14M6 13l6 6 6-6",
  left: "M15 5l-7 7 7 7",
  right: "M9 5l7 7-7 7",
  edit: "M4 20h4L19 9l-4-4L4 16v4z",
  trash: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13",
  plus: "M12 5v14M5 12h14",
  heart: "M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.500 10z",
  comment: "M4 5h16v11H10l-4 4v-4H4z",
  workout: "M4 9v6M7 6v12M17 6v12M20 9v6M7 12h10",
  meals: "M7 3v7a2 2 0 0 0 4 0V3M9 12v9M17 3c-2 1.5-3 4-3 7h3zm0 7v11",
  feed: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4",
  progress: "M5 20v-7M12 20V5M19 20v-10",
};

export function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", ICONS[name]);
  svg.append(path);
  return svg;
}

export const iconButton = (name, label, props) =>
  h("button", { type: "button", class: "icon-button", "aria-label": label, title: label, ...props }, icon(name));

/*
  Replaces a container's content while keeping what the visitor was doing: the focused control
  (matched by key), the cursor in it, and which notes were open.
*/
export function draw(container, ...children) {
  const active = container.contains(document.activeElement) ? document.activeElement : null;
  const key = active?.dataset.key;
  const cursor = active?.matches("input, textarea") ? [active.selectionStart, active.selectionEnd] : null;
  const open = new Set([...container.querySelectorAll("details[open]")].map((details) => details.dataset.key));

  container.replaceChildren(...children.flat(Infinity).filter(Boolean));

  for (const details of container.querySelectorAll("details")) details.open = open.has(details.dataset.key);
  if (!key) return;
  const next = container.querySelector(`[data-key="${CSS.escape(key)}"]`);
  next?.focus({ preventScroll: true });
  if (cursor && next) next.setSelectionRange(...cursor);
}

let toastTimer;
export function toast(message) {
  const element = document.getElementById("toast");
  element.textContent = message;
  element.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.classList.remove("visible"), 4000);
}
