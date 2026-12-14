import browser from "webextension-polyfill";
import { modelId, originalImage } from "./gallery";

const selected = new Map<string, string>();
const controls = new Map<
  HTMLAnchorElement,
  { id: string; url: string; host: HTMLSpanElement; input: HTMLInputElement }
>();
let currentModel: string | undefined;
let selecting = false;
let queueing = false;
let frame = 0;

const toolbar = document.createElement("span");
const tools = toolbar.attachShadow({ mode: "closed" });
tools.innerHTML = `
  <style>
    :host { display: inline-flex; }
    div { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
    button { font: inherit; color: ButtonText; background: ButtonFace; border: 1px solid GrayText;
      border-radius: 5px; padding: 3px 8px; cursor: pointer; }
    button:disabled { opacity: .6; cursor: default; }
    [hidden] { display: none; }
    output { font-size: .85em; }
  </style>
  <div>
    <button id="toggle" type="button" aria-pressed="false">Select images</button>
    <button id="download" type="button" hidden>Download selected (0)</button>
    <button id="clear" type="button" hidden>Clear selection</button>
    <output aria-live="polite"></output>
  </div>`;
const toggle = tools.querySelector<HTMLButtonElement>("#toggle")!;
const download = tools.querySelector<HTMLButtonElement>("#download")!;
const clear = tools.querySelector<HTMLButtonElement>("#clear")!;
const status = tools.querySelector("output")!;

function updateControls() {
  toggle.textContent = selecting ? "Done selecting" : "Select images";
  toggle.setAttribute("aria-pressed", String(selecting));
  toggle.disabled = queueing;
  download.hidden = clear.hidden = !selecting;
  download.disabled = clear.disabled = queueing || selected.size === 0;
  download.textContent = `Download selected (${selected.size})`;
  for (const { id, input } of controls.values()) {
    input.checked = selected.has(id);
    input.disabled = queueing;
  }
}

toggle.addEventListener("click", (event) => {
  if (!event.isTrusted || queueing) return;
  selecting = !selecting;
  status.textContent = "";
  syncGallery();
});

clear.addEventListener("click", (event) => {
  if (!event.isTrusted || queueing) return;
  selected.clear();
  status.textContent = "";
  updateControls();
});

download.addEventListener("click", async (event) => {
  const model = currentModel;
  if (!event.isTrusted || !model || model !== modelId(new URL(location.href)) || queueing) return;
  queueing = true;
  updateControls();
  const batch = [...selected];
  let queued = 0;
  for (const [index, [id, url]] of batch.entries()) {
    if (model !== modelId(new URL(location.href))) break;
    status.textContent = `Queuing ${index + 1} of ${batch.length}…`;
    const accepted = await browser.runtime
      .sendMessage({ type: "CC_CIVITAI_DOWNLOAD", model, id, url })
      .catch(() => false);
    if (accepted === true) {
      queued++;
      if (model === currentModel) selected.delete(id);
    }
  }
  queueing = false;
  if (model === currentModel) {
    const failed = batch.length - queued;
    status.textContent = failed
      ? `Queued ${queued}. Could not queue ${failed}. Retry with Download selected.`
      : `Queued ${queued} ${queued === 1 ? "image" : "images"}.`;
  }
  updateControls();
});

function addCheckbox(link: HTMLAnchorElement, id: string, url: string) {
  const host = document.createElement("span");
  host.style.cssText = "display:block; position:relative; height:0";
  const shadow = host.attachShadow({ mode: "closed" });
  shadow.innerHTML = `
    <style>
      label { position: absolute; z-index: 10; inset: 8px auto auto 8px; display: grid;
        place-items: center; width: 30px; height: 30px; border-radius: 5px; background: Canvas;
        box-shadow: 0 1px 5px #0008; cursor: pointer; }
      input { width: 18px; height: 18px; cursor: pointer; }
    </style>
    <label><input type="checkbox"></label>`;
  const input = shadow.querySelector("input")!;
  input.setAttribute("aria-label", `Select image ${id}`);
  host.addEventListener("click", (event) => event.stopPropagation());
  input.addEventListener("change", (event) => {
    if (!event.isTrusted || queueing || !selecting) return;
    if (input.checked) selected.set(id, url);
    else selected.delete(id);
    status.textContent = "";
    updateControls();
  });
  link.before(host);
  controls.set(link, { id, url, host, input });
}

function syncGallery() {
  const model = modelId(new URL(location.href));
  if (model !== currentModel) {
    currentModel = model;
    selecting = false;
    selected.clear();
    status.textContent = "";
  }

  const gallery = model && document.querySelector('[data-tour="model:gallery"]');
  const heading = gallery
    ? [...gallery.querySelectorAll("h2")].find((h) => h.textContent?.trim() === "Gallery")
    : undefined;
  if (heading && toolbar.previousElementSibling !== heading) heading.after(toolbar);
  else if (!heading) toolbar.remove();

  const candidates = new Map<HTMLAnchorElement, { id: string; url: string }>();
  if (gallery && selecting) {
    for (const link of gallery.querySelectorAll<HTMLAnchorElement>('a[href*="/images/"]')) {
      const target = new URL(link.href);
      const id = /^\/images\/(\d+)\/?$/.exec(target.pathname)?.[1];
      const img = link.querySelector("img");
      const image = img && originalImage(img.currentSrc || img.src);
      if (target.origin === location.origin && id && image) {
        candidates.set(link, { id, url: image.url });
      }
    }
  }
  for (const [link, control] of controls) {
    const candidate = candidates.get(link);
    if (
      candidate?.id === control.id &&
      candidate.url === control.url &&
      control.host.nextElementSibling === link
    )
      continue;
    control.host.remove();
    controls.delete(link);
  }
  for (const [link, { id, url }] of candidates) {
    if (!controls.has(link)) addCheckbox(link, id, url);
  }
  updateControls();
}

function scheduleSync() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    syncGallery();
  });
}

new MutationObserver(scheduleSync).observe(document.body, {
  childList: true,
  subtree: true,
  attributes: true,
  attributeFilter: ["href", "src", "srcset"],
});
document.addEventListener("load", scheduleSync, true);
window.addEventListener("popstate", scheduleSync);
syncGallery();
