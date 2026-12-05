"use strict";

const $ = id => document.getElementById(id);
const mode = new URLSearchParams(location.search).get("mode") === "endless" ? "endless" : "daily";
const politicalRoot = { id: "politics", name: "Political ideologies" };
const graphGuide = $("tree-note").textContent;
const view = $("tree-view");
const graph = $("tree");
const hideEliminated = $("hide-eliminated");
const filterKey = "ideologicle.hideEliminated";
try { hideEliminated.checked = localStorage.getItem(filterKey) !== "false"; } catch { /* Optional preference. */ }
const maxZoom = 128;
let treeZoom = 1;
let nodes, setup, puzzle, storageKey, guesses = [], result = { rows: [], answer: null };
let selected = null, matches = [], activeOption = -1, busy = true;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function path(id) {
  const items = [];
  for (let node = nodes.get(id); node; node = nodes.get(node.parent)) items.unshift(node);
  return items;
}

const workspace = $("workspace");
const reference = $("reference");
const compactView = matchMedia("(max-width: 52rem)");
let referenceId = null;
let referenceTrigger = null;

function fillImageCredit(credit, image) {
  credit.replaceChildren(link(image.credit, image.source), " · ",
    image.licenseUrl ? link(image.license, image.licenseUrl) : image.license);
  credit.closest("details").open = false;
}

function showReference(id, trigger) {
  referenceTrigger = trigger;
  if (referenceId === id) return;
  referenceId = id;
  const entry = nodes.get(id);
  $("reference-title").textContent = entry.name;
  $("reference-image").src = "/images/" + encodeURIComponent(id) + ".webp";
  $("image-caption").textContent = entry.image.caption;
  fillImageCredit($("image-credit"), entry.image);
  $("reference-summary").textContent = entry.description;
  $("reference-source").href = entry.source;
  reference.inert = false;
  workspace.classList.add("show-reference");
  if (compactView.matches && view.contains(trigger)) $("reference-close").focus({preventScroll: true});
}

function closeReference(restoreFocus = false) {
  if (!referenceId) return;
  referenceId = null;
  workspace.classList.remove("show-reference");
  reference.inert = true;
  if (restoreFocus) {
    const target = referenceTrigger?.isConnected && !referenceTrigger.closest("[inert]") ? referenceTrigger : view;
    target.focus({preventScroll: true});
  }
}
$("reference-close").addEventListener("click", () => closeReference(true));
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && referenceId && !$("clue-guide").open && !$("help").open) closeReference(reference.contains(document.activeElement));
});

function normalized(text) {
  return text.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g, "");
}
function hideMatches() {
  matches = [];
  activeOption = -1;
  $("options").hidden = true;
  $("guess").setAttribute("aria-expanded", "false");
  $("guess").removeAttribute("aria-activedescendant");
}
function setOption(index) {
  activeOption = index;
  [...$("options").children].forEach((li, i) => li.setAttribute("aria-selected", i === index));
  const li = $("options").children[index];
  $("guess").setAttribute("aria-activedescendant", li.id);
  li.scrollIntoView({ block: "nearest" });
}
function search() {
  selected = null;
  hideMatches();
  const query = normalized($("guess").value);
  if (!query || busy || result.answer) {
    closeReference();
    $("hint").textContent = "";
    updateControls();
    return;
  }
  const ranked = [];
  for (const entry of setup.entries) {
    if (hideEliminated.checked && !entry.possible) continue;
    let best = Infinity, label;
    for (const name of [entry.name, ...entry.aliases]) {
      const key = normalized(name);
      const rank = key === query ? 0 : key.startsWith(query) ? 1 : key.includes(query) ? 2 : Infinity;
      if (rank < best) { best = rank; label = name; }
    }
    if (label && (!guesses.includes(entry.id) || best === 0)) ranked.push({ entry, label, rank: best });
  }
  ranked.sort((a,b) => a.rank - b.rank || a.entry.name.localeCompare(b.entry.name));
  matches = ranked.slice(0, 9);
  if (matches.length && matches[0].rank === 0) {
    selected = matches[0].entry.id;
    showReference(selected, $("guess"));
  } else {
    closeReference();
  }
  $("options").replaceChildren();
  matches.forEach(({entry, label}, i) => {
    const li = el("li", "", entry.name);
    li.id = "option-" + i;
    li.setAttribute("role", "option");
    li.setAttribute("aria-selected", "false");
    li.append(el("small", "", label === entry.name ? nodes.get(entry.parent).name : label));
    li.addEventListener("mousedown", e => e.preventDefault());
    li.addEventListener("click", () => select(entry.id));
    $("options").append(li);
  });
  $("options").hidden = !matches.length;
  $("guess").setAttribute("aria-expanded", String(Boolean(matches.length)));
  $("hint").textContent = guesses.includes(selected) ? "Already guessed this round." :
    matches.length ? "" : "No available matches. Try another name.";
  updateControls();
}
function select(id, trigger = $("guess")) {
  if (busy) return;
  showReference(id, trigger);
  if (result.answer) return;
  selected = id;
  const bar = graph.querySelector('[data-id="' + CSS.escape(id) + '"]');
  const box = view.getBoundingClientRect();
  const rect = bar.getBoundingClientRect();
  if (!bar.inert && (rect.right <= box.left || rect.left >= box.right || rect.bottom <= box.top || rect.top >= box.bottom)) {
    view.scrollTo(bar.offsetLeft + (Math.min(bar.offsetWidth, view.clientWidth) - view.clientWidth) / 2,
      bar.offsetTop + (bar.offsetHeight - view.clientHeight) / 2);
  }
  $("guess").value = nodes.get(id).name;
  hideMatches();
  $("hint").textContent = guesses.includes(id) ? "Already guessed this round." : "";
  updateControls();
}
function updateControls() {
  const previous = graph.querySelector('[aria-pressed="true"]');
  if (previous) previous.setAttribute("aria-pressed", "false");
  if (selected) graph.querySelector('[data-id="' + CSS.escape(selected) + '"]')?.setAttribute("aria-pressed", "true");
  $("guess").disabled = busy || !!result.answer;
  $("submit").disabled = busy || !!result.answer || !selected || guesses.includes(selected) ||
    (hideEliminated.checked && !nodes.get(selected).possible);
  $("next").hidden = !(mode === "endless" && result.answer);
}
// Every terminal branch occupies one column. Ancestors span the same columns as their leaves.
function prepareGraph() {
  for (const node of nodes.values()) {
    node.children = [];
    node.lineage = path(node.id).map(n => n.id);
  }
  for (const node of nodes.values()) {
    if (node.parent) nodes.get(node.parent).children.push(node);
  }
  function measure(node) {
    const total = node.children.reduce((sum, child) => sum + measure(child), 0);
    node.width = total || 1;
    node.children.sort((a, b) => b.width - a.width);
    return node.width;
  }
  measure(politicalRoot);

  // Related bars stay in the same color family at every zoom level.
  function tint(node, hue, lightness) {
    node.fill = "hsl(" + hue + " 59% " + lightness + "%)";
    node.children.forEach((child, index) => {
      tint(child, hue + (index % 3 - 1) * 5, Math.min(85, lightness + 5));
    });
  }
  const hues = [210, 186, 236, 197, 218, 171];
  politicalRoot.children.forEach((child, i) => tint(child, hues[i % hues.length], 65));
}

function fitBarLabels() {
  const bars = [...graph.querySelectorAll(".bar:not([inert])")];
  // Batch layout reads between text updates so a large catalog only needs a few layout passes.
  for (const bar of bars) {
    bar.firstElementChild.textContent = bar.dataset.marker + nodes.get(bar.dataset.id).name;
  }
  const overflowing = bars.filter(bar => bar.firstElementChild.scrollWidth > bar.clientWidth);
  const narrow = overflowing.filter(bar => bar.clientWidth < 49 && bar.firstElementChild.scrollWidth > bar.clientWidth);
  for (const bar of narrow) bar.firstElementChild.textContent = bar.dataset.marker.trim();
}

// Test only the tree information the player has already seen.
function matchesTreeClues(node, lineage) {
  if (result.answer) return node.id === result.answer.id;
  return result.rows.every(row => {
    switch (row.relation) {
      case "exact": return node.id === row.id;
      case "narrower": return node.id !== row.id && lineage.includes(row.id);
      case "broader": return node.id !== row.id && nodes.get(row.id).lineage.includes(node.id);
      case "neighbor":
        return !lineage.includes(row.excluded) && !nodes.get(row.id).lineage.includes(node.id);
    }
  });
}

function makeBar(node, depth) {
  const bar = el("button", "bar");
  bar.type = "button";
  bar.dataset.id = node.id;
  bar.style.setProperty("--depth", depth);
  if (node.image) {
    bar.style.setProperty("--fill", node.fill);
    bar.style.setProperty("--photo", 'url("/images/' + encodeURIComponent(node.id) + '.webp")');
  }
  bar.append(el("span", "bar-label"));
  const describe = () => { $("tree-note").textContent = bar.title; };
  bar.addEventListener("pointerenter", describe);
  bar.addEventListener("focus", describe);
  bar.addEventListener("click", () => {
    if (node.aliases) select(node.id, bar);
    if (node.children.length) fitBranch(bar, node.columns, politicalRoot.columns);
  });
  graph.append(bar);
  return bar;
}

function drawTree(animate = false) {
  stopBranchMotion();
  const root = politicalRoot;
  const previousColumns = root.columns;
  const previousLayers = Number(view.style.getPropertyValue("--layers"));
  const shared = new Set(result.rows.flatMap(row => row.confirmed));
  if (result.answer) nodes.get(result.answer.id).lineage.forEach(id => shared.add(id));
  // A ruled-out ancestor may still be needed to connect possible answers to the root.
  function measure(node) {
    const children = node.children.reduce((sum, child) => sum + measure(child), 0);
    node.possible = !!node.aliases && matchesTreeClues(node, node.lineage);
    node.remaining = children || (node.possible ? 1 : 0);
    node.columns = hideEliminated.checked ? node.remaining : node.width;
    return node.remaining;
  }
  measure(root);
  let layers = 0;
  view.classList.toggle("reflowing", animate);
  function place(node, depth, column) {
    const bar = node.bar ??= makeBar(node, depth);
    const confirmed = shared.has(node.id);
    const excluded = !node.remaining;
    if (node.columns) layers = Math.max(layers, depth + 1);
    const start = column / root.columns, span = node.columns / root.columns;
    // A branch spans its leaf columns and the 1px gaps between them.
    bar.style.left = 'calc(' + start * 100 + '% + ' + (start === 1 ? 0 : start) + 'px)';
    bar.style.width = node.columns ? 'calc(' + span * 100 + '% - ' + (1 - span) + 'px)' : '0px';
    bar.classList.toggle("excluded", excluded);
    bar.classList.toggle("shared", confirmed);
    bar.inert = !node.columns;
    bar.dataset.marker = confirmed ? "✓ " : excluded ? "× " : "";
    const status = confirmed ? "Shared path" : excluded ? "Ruled out" : "";
    bar.title = node.lineage.map(id => nodes.get(id).name).join(" › ") + (status ? " · " + status : "");
    bar.setAttribute("aria-label", [node.name, status].filter(Boolean).join(" · "));
    if (node.aliases) bar.setAttribute("aria-pressed", String(selected === node.id));
    for (const child of node.children) {
      place(child, depth + 1, column);
      column += child.columns;
    }
  }
  place(root, 0, 0);
  view.style.setProperty("--layers", layers);
  // The remaining branches now fill one viewport. Fit that layout as the bars reflow.
  if (animate && treeZoom > 1 && (root.columns !== previousColumns || layers !== previousLayers)) {
    fitFullTree();
  }
  fitBarLabels();
  $("tree-note").textContent = graphGuide;
}
function setTreeScale(value, updateLabels = true) {
  const next = Math.max(1, Math.min(maxZoom, value));
  if (treeZoom === next) return;
  treeZoom = next;
  // Widen the bars to reveal their labels. Keep the text at its normal reading size.
  graph.style.width = treeZoom * 100 + "%";
  graph.style.setProperty("--row-scale", Math.min(2, Math.sqrt(treeZoom)));
  $("zoom-level").value = Math.round(treeZoom * 100) + "%";
  $("zoom-out").disabled = treeZoom === 1;
  $("zoom-in").disabled = treeZoom === maxZoom;
  $("tree-reset").disabled = treeZoom === 1;
  if (updateLabels) fitBarLabels();
}

function fitFullTree() {
  if (politicalRoot.bar) fitBranch(politicalRoot.bar, politicalRoot.columns, politicalRoot.columns);
}

function resetTreeView() {
  stopBranchMotion();
  setTreeScale(1);
  view.scrollTo(0, 0);
}

function zoomAt(value, x = view.clientWidth / 2, y = view.clientHeight / 2, destX = x, destY = y) {
  stopBranchMotion();
  if (!graph.offsetHeight) return;
  const worldX = (view.scrollLeft + x) / graph.offsetWidth;
  const worldY = (view.scrollTop + y) / graph.offsetHeight;
  setTreeScale(value);
  view.scrollTo(worldX * graph.offsetWidth - destX, worldY * graph.offsetHeight - destY);
}

let branchFrame = 0;
function stopBranchMotion() {
  if (!branchFrame) return;
  cancelAnimationFrame(branchFrame);
  branchFrame = 0;
  fitBarLabels();
}

function fitBranch(bar, columns, totalColumns) {
  stopBranchMotion();
  if (!columns || !view.clientWidth) return;
  const initialScale = treeZoom;
  const initialLeft = (bar.offsetLeft - view.scrollLeft) / view.clientWidth;
  const initialTop = bar.offsetTop - view.scrollTop;
  const started = performance.now();
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  function step(now) {
    const t = reducedMotion ? 1 : Math.min(1, (now - started) / 360);
    const progress = t * t * (3 - 2 * t);
    // The profile can resize the viewport during the zoom. Fit the current width.
    const width = view.clientWidth;
    if (!width) { stopBranchMotion(); return; }
    previousViewWidth = width;
    const target = Math.min(maxZoom, ((width + 1) * totalColumns / columns - 1) / width);
    setTreeScale(initialScale * Math.pow(target / initialScale, progress), false);
    const top = initialTop + (view.clientHeight / 3 - initialTop) * progress;
    view.scrollTo(bar.offsetLeft - initialLeft * width * (1 - progress), bar.offsetTop - top);
    if (t < 1) branchFrame = requestAnimationFrame(step);
    else { branchFrame = 0; fitBarLabels(); }
  }
  step(started);
}

view.addEventListener("wheel", event => {
  if (!graph.childElementCount || event.deltaX === 0 && event.deltaY === 0) return;
  stopBranchMotion();
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? view.clientHeight : 1;
  event.preventDefault();
  if (!event.ctrlKey && (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY))) {
    view.scrollLeft += (event.deltaX || event.deltaY) * unit;
    return;
  }
  const box = view.getBoundingClientRect();
  const factor = Math.exp(-event.deltaY * unit * (event.ctrlKey ? .01 : .003));
  zoomAt(treeZoom * factor, event.clientX - box.left, event.clientY - box.top);
}, {passive: false});

view.addEventListener("keydown", event => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  stopBranchMotion();
  const step = Math.max(48, view.clientWidth / 5);
  switch (event.key) {
    case "+": case "=": zoomAt(treeZoom * 2); break;
    case "-": zoomAt(treeZoom / 2); break;
    case "Home": fitFullTree(); break;
    case "ArrowLeft": view.scrollLeft -= step; break;
    case "ArrowRight": view.scrollLeft += step; break;
    case "ArrowUp": view.scrollTop -= 48; break;
    case "ArrowDown": view.scrollTop += 48; break;
    default: return;
  }
  event.preventDefault();
});

const pointers = new Map();
let lastGesture = null;
let suppressClick = false;

function gesture() {
  const [a, b] = pointers.values();
  if (!a) return null;
  if (!b) return {x: a.x, y: a.y, distance: 0};
  return {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y)};
}

view.addEventListener("pointerdown", event => {
  if (event.button !== 0 || pointers.size >= 2) return;
  stopBranchMotion();
  if (!pointers.size) suppressClick = false;
  pointers.set(event.pointerId, {x: event.clientX, y: event.clientY});
  lastGesture = gesture();
  if (pointers.size === 2) suppressClick = true;
  // Capture on the original bar so an ordinary tap still receives its native click.
  event.target.setPointerCapture(event.pointerId);
});

view.addEventListener("pointermove", event => {
  if (!pointers.has(event.pointerId)) return;
  pointers.set(event.pointerId, {x: event.clientX, y: event.clientY});
  const now = gesture();
  const dx = now.x - lastGesture.x, dy = now.y - lastGesture.y;
  if (!suppressClick && Math.hypot(dx, dy) < 5) return;
  suppressClick = true;
  view.classList.add("dragging");
  if (pointers.size === 2 && now.distance && lastGesture.distance) {
    const box = view.getBoundingClientRect();
    zoomAt(treeZoom * now.distance / lastGesture.distance,
      lastGesture.x - box.left, lastGesture.y - box.top, now.x - box.left, now.y - box.top);
  } else {
    view.scrollBy(-dx, -dy);
  }
  lastGesture = now;
});

function releasePointer(event) {
  if (!pointers.delete(event.pointerId)) return;
  lastGesture = gesture();
  if (!lastGesture) view.classList.remove("dragging");
}
view.addEventListener("pointerup", releasePointer);
view.addEventListener("pointercancel", releasePointer);
view.addEventListener("lostpointercapture", releasePointer);
view.addEventListener("click", event => {
  if (suppressClick && event.detail !== 0) {
    event.stopPropagation();
    event.preventDefault();
  }
}, true);

function relationText(row) {
  switch (row.relation) {
    case "exact": return ["Exact match", "You found the ideology."];
    case "broader": return ["Go broader", "One of its ancestors is the answer."];
    case "narrower": return ["Go narrower", "The answer is below this guess."];
    default: return ["Switch branch", "The answer is outside this subtree and its ancestors."];
  }
}
const extremismLabels = {
  endorses: "Advocates political violence",
  renounces: "Rejects political violence",
  unspecified: "No single stated position"
};

document.querySelector(".history thead").addEventListener("click", event => {
  const button = event.target.closest("[data-guide]");
  if (!button || !setup) return;
  const options = setup.clueOptions;
  const guides = {
    "Tree clue": ["Where the answer sits relative to your guess.", {Outcomes: ["Exact", "Go deeper", "Go broader", "Switch branch"]}],
    Emergence: ["How the answer’s period compares with the period of your guess.", {Outcomes: ["Earlier", "Later", "Overlap"]}],
    Origin: ["A shared place takes precedence over a shared region.", {Outcomes: ["Same place", "Same region", "Other region"], Places: options.places, Regions: options.regions}],
    Extremism: ["The tile shows whether the movements share a stance on political violence.", {Stances: Object.values(extremismLabels)}],
    Method: ["How movements pursue change. A tile names a shared method or shows “No overlap.”", {Methods: options.methods}],
    Goal: ["What movements seek to achieve. A tile names a shared goal or shows “No overlap.”", {Goals: options.goals}],
    Roots: ["Major historical currents that shaped the movement’s ideas. Each movement also inherits the roots of every ancestor on its tree path. A tile names a shared root, shows “No overlap,” or reads “Unclear” when a comparison is unavailable.", {Roots: options.roots}]
  };
  const name = button.dataset.guide;
  const [description, groups] = guides[name];
  $("guide-title").textContent = name;
  $("guide-description").textContent = description;
  const content = $("guide-values");
  content.replaceChildren();
  for (const [heading, values] of Object.entries(groups)) {
    if (Object.keys(groups).length > 1) content.append(el("h3", "", heading));
    const list = el("ul");
    list.append(...values.map(value => el("li", "", value)));
    content.append(list);
  }
  hideTip();
  $("clue-guide").showModal();
});

const tileTip = document.querySelector('#tile-tip');
let tipTarget;
function hideTip() {
  tileTip.hidden = true;
  tipTarget = null;
}

function showTip(target) {
  tipTarget = target;
  tileTip.textContent = target.getAttribute('aria-label');
  tileTip.hidden = false;
  const box = target.getBoundingClientRect();
  const tip = tileTip.getBoundingClientRect();
  tileTip.style.left = Math.max(6, Math.min(innerWidth - tip.width - 6, box.left + (box.width - tip.width) / 2)) + 'px';
  tileTip.style.top = (box.top > tip.height + 8 ? box.top - tip.height - 6 : box.bottom + 6) + 'px';
}

for (const type of ['pointerover', 'focusin', 'click']) {
  $("history").addEventListener(type, event => {
    const target = event.target.closest('.tile-face');
    if (target) showTip(target);
  });
}
$("history").addEventListener('pointerleave', () => {
  if (document.activeElement !== tipTarget) hideTip();
});
$("history").addEventListener('focusout', hideTip);
document.addEventListener('pointerdown', event => {
  if (!event.target.closest('.tile-face')) hideTip();
});
document.addEventListener('keydown', event => { if (event.key === 'Escape') hideTip(); });
window.addEventListener('scroll', hideTip, true);
window.addEventListener('resize', hideTip);

function clueTile(line, icon, label, detail, state) {
  const cell = line.insertCell();
  cell.className = state;
  const button = el("button", "tile-face");
  button.type = "button";
  button.setAttribute("aria-label", detail);
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(ns, "use");
  use.setAttribute("href", "/clue-icons.svg#" + icon);
  svg.append(use);
  button.append(svg, el("span", "", label));
  cell.append(button);
}

function drawHistory() {
  hideTip();
  const history = $("history");
  history.replaceChildren();
  history.closest("table").hidden = false;
  for (const row of result.rows) {
    const line = history.insertRow();
    const name = el("th", row.relation === "exact" ? "match" : "");
    name.scope = "row";
    const button = el("button", "history-entry", nodes.get(row.id).name);
    button.type = "button";
    button.addEventListener("click", () => select(row.id, button));
    name.append(button);
    line.append(name);

    const [relation, explanation] = relationText(row);
    const [arrow, branch] = {
      exact: ["check", "Exact"], narrower: ["arrow-down", "Go deeper"],
      broader: ["corner-left-up", "Go broader"], neighbor: ["arrow-up", "Switch branch"]
    }[row.relation];
    const shared = row.sharedTags.map(id => nodes.get(id).name).join(", ");
    clueTile(line, arrow, branch, relation + " · " + explanation + (shared ? " · Also connected through " + shared : ""),
      row.relation === "exact" ? "match" : "direction");

    const [clock, period] = {earlier: ["arrow-left", "Earlier"], later: ["arrow-right", "Later"], overlap: ["equal", "Overlap"]}[row.time];
    clueTile(line, clock, period, "Emergence · " + row.period + " · " + period, row.time === "overlap" ? "match" : "direction");
    const [pin, place] = {place: ["map-pin", "Same place"], region: ["map", "Same region"], different: ["globe", "Other region"]}[row.origin];
    clueTile(line, pin, place, "Origin · " + row.places.join(", ") + " · " + place, {place: "match", region: "direction", different: "miss"}[row.origin]);
    const category = row.extremismMatch ? "Same category" : "Different category";
    clueTile(line, row.extremismMatch ? "check" : "x", row.extremismMatch ? "Same" : "Different",
      "Extremism · " + extremismLabels[row.extremism] + " · " + category, row.extremismMatch ? "match" : "miss");
    for (const [heading, clue] of [["Political method", row.method], ["Political goal", row.goal], ["Intellectual roots", row.roots]]) {
      if (!clue) {
        clueTile(line, "minus", "Unclear", "Intellectual roots · Insufficient evidence to compare these entries.", "unknown");
        continue;
      }
      const match = clue.shared.length > 0;
      const detail = heading + " · Guess: " + clue.guess.join(", ") +
        (match ? " · Shared: " + clue.shared.join(", ") : " · No overlap");
      clueTile(line, match ? "check" : "x", clue.shared[0] ?? "No overlap", detail, match ? "match" : "miss");
    }
  }
  for (let i = result.rows.length; i < setup.limit; i++) {
    const line = history.insertRow();
    line.className = "unused";
    line.setAttribute("aria-hidden", "true");
    for (let col = 0; col < history.closest("table").tHead.rows[0].cells.length; col++) {
      const cell = line.insertCell();
      if (col === 0) cell.textContent = String(i + 1).padStart(2, "0");
    }
  }
}
function link(text, href) {
  const a = el("a", "", text);
  a.href = href;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  return a;
}
const timeCursor = $("time-cursor");
function yearLabel(year) {
  return year < 0 ? -year + " BCE" : String(year);
}

// Use consecutive positions for 1 BCE and 1 CE.
const yearPosition = year => year < 0 ? year + 1 : year;
const positionLabel = position => yearLabel(position <= 0 ? position - 1 : position);
let timelineWindow;
let timelineView;
let timelineFrame;

function updateTimeDetail(inspecting) {
  if (!timelineWindow) return;
  const { first, last, summary } = timelineWindow;
  const year = timeCursor.valueAsNumber;
  const state = !result.rows.length ? "Unknown" :
    year >= first && year <= last ? "Within possible window" : "Ruled out";
  const text = positionLabel(year) + " · " + state;
  $("time-detail").textContent = inspecting ? text : summary;
  timeCursor.setAttribute("aria-valuetext", text);
  const fraction = (year - timelineView.min + .5) / (timelineView.max - timelineView.min + 1);
  $("time-band").style.setProperty("--cursor", fraction * 100 + "%");
  $("time-band").classList.toggle("inspecting", inspecting);
}
timeCursor.addEventListener("input", () => updateTimeDetail(true));
timeCursor.addEventListener("focus", () => updateTimeDetail(true));
timeCursor.addEventListener("blur", () => updateTimeDetail(false));
timeCursor.addEventListener("pointerleave", () => updateTimeDetail(document.activeElement === timeCursor));
timeCursor.addEventListener("pointermove", event => {
  if (!timelineWindow || event.pointerType !== "mouse" || event.buttons) return;
  const rect = timeCursor.getBoundingClientRect();
  const fraction = (event.clientX - rect.left) / rect.width;
  timeCursor.value = Math.floor(timelineView.min + fraction * (timelineView.max - timelineView.min + 1));
  updateTimeDetail(true);
});

function drawTimeline(animate) {
  const periods = setup.periods;
  const min = yearPosition(periods[0][0]);
  const max = yearPosition(Math.max(...periods.map(([, end]) => end)));
  const compatible = periods.filter(([start, end]) => result.rows.every(row => {
    const [from, to] = row.years;
    return (end < from ? "earlier" : start > to ? "later" : "overlap") === row.time;
  }));
  const first = yearPosition(compatible[0][0]);
  const last = yearPosition(Math.max(...compatible.map(([, end]) => end)));
  const dates = first === last ? positionLabel(first) : positionLabel(first) + " – " + positionLabel(last);
  timelineWindow = {first, last, summary: result.rows.length ? dates + " possible" : "All years unknown"};
  $("time-band").classList.toggle("scored", result.rows.length > 0);
  // Leave enough surrounding years to see the boundaries, even for a single-year clue.
  const margin = Math.max(2, Math.ceil((last - first + 1) * .12));
  const target = {min: Math.max(min, first - margin), max: Math.min(max, last + margin)};
  const from = timelineView;
  cancelAnimationFrame(timelineFrame);
  if (!animate || !from || matchMedia("(prefers-reduced-motion: reduce)").matches ||
      (from.min === target.min && from.max === target.max)) {
    paintTimeline(target);
    return;
  }
  const started = performance.now();
  function frame(now) {
    const t = Math.min(1, (now - started) / 450);
    const eased = t * t * (3 - 2 * t);
    if (t === 1) { paintTimeline(target); return; }
    paintTimeline({
      min: from.min + (target.min - from.min) * eased,
      max: from.max + (target.max - from.max) * eased
    });
    timelineFrame = requestAnimationFrame(frame);
  }
  frame(started);
}

function paintTimeline(bounds) {
  timelineView = bounds;
  const {min, max} = bounds;
  const span = max - min + 1;
  timeCursor.min = Math.round(min);
  timeCursor.max = Math.round(max);
  $("time-window").style.left = (timelineWindow.first - min) / span * 100 + "%";
  $("time-window").style.width = (timelineWindow.last - timelineWindow.first + 1) / span * 100 + "%";

  // Keep the axis readable as the spacing changes from centuries to individual years.
  const unit = 10 ** Math.floor(Math.log10(span / 4));
  const step = Math.max(1, [1, 2, 5, 10].find(n => n * unit >= span / 4) * unit);
  const marks = [min];
  for (let pos = Math.ceil(min / step) * step; pos < max; pos += step) {
    if (pos > min + span * .16 && pos < max - span * .16) marks.push(pos);
  }
  marks.push(max);
  $("time-axis").replaceChildren(...marks.map(pos => {
    const label = el("span", "", positionLabel(Math.round(pos)));
    label.style.left = (pos - min) / (max - min) * 100 + "%";
    return label;
  }));
  updateTimeDetail(document.activeElement === timeCursor);
}

function draw(animate = false) {
  const used = guesses.length;
  $("used").textContent = used + " / " + setup.limit + " guesses";
  drawTree(animate);
  drawHistory();
  drawTimeline(animate);
  const reveal = $("reveal"), answer = result.answer;
  $("show-result").hidden = !answer;
  if (answer) {
    $("result-score").textContent = result.won ? "Solved in " + used + " of " + setup.limit + " guesses" : "Out of guesses";
    const entry = nodes.get(answer.id);
    $("result-name").textContent = entry.name;
    $("result-image").src = "/images/" + encodeURIComponent(entry.id) + ".webp";
    $("result-image").alt = entry.image.caption;
    fillImageCredit($("result-credit"), entry.image);
    const squares = {match: "🟩", direction: "🟨", miss: "⬛", unknown: "⬜"};
    const grid = Array.from($("history").rows).slice(0, used).map(line =>
      Array.from(line.cells, cell => squares[cell.className] ?? squares.miss).join(""));
    const round = mode === "daily" ? "Daily " + setup.date : "Endless #" + (puzzle.round + 1);
    const score = (result.won ? used : "X") + "/" + setup.limit;
    const url = new URL(location.pathname, location.origin);
    if (mode === "endless") url.searchParams.set("mode", "endless");
    $("share-text").value = ["Ideologicle " + round + " · " + score, ...grid, "", url.href].join("\n");
    $("share-text").hidden = true;
    $("copy-status").textContent = "";
    $("result-details").replaceChildren(el("p", "facts", path(answer.id).map(n => n.name).join("  /  ")),
      el("p", "", answer.summary), el("p", "facts", answer.period + " · " + answer.places.join(", ") + " · " + extremismLabels[answer.extremism]));
    $("result-details").append(el("p", "facts", "Intellectual roots · " + (answer.roots.join(", ") || "Unclear")));
    $("result-details").append(link("Historical reference", answer.source));
    $("result-next").hidden = mode !== "endless";
    if ($("help").open) $("help").close();
    reveal.showModal();
  }
  updateControls();
}
function readSaved() {
  try { return JSON.parse(localStorage.getItem(storageKey)); } catch { return null; }
}
function save() {
  try { localStorage.setItem(storageKey, JSON.stringify({ puzzle, guesses })); } catch { /* Play still works without storage. */ }
}
function newDeck() { return crypto.getRandomValues(new Uint32Array(1))[0]; }
function savedRound(saved) {
  if (mode === "daily") return {mode, date: setup.date};
  if (saved?.puzzle?.mode === mode && [saved.puzzle.seed, saved.puzzle.round].every(n => Number.isInteger(n) && n >= 0 && n <= 0xffffffff)) {
    return saved.puzzle;
  }
  return {mode, seed: newDeck(), round: 0, pool: setup.entries.length};
}
async function score(ids) {
  const response = await fetch("/api/play", { method:"POST", headers:{"Content-Type":"application/json"},
    body:JSON.stringify({puzzle, guesses:ids}) });
  if (response.status === 409) { location.reload(); throw new Error("Opening the new daily puzzle…"); }
  if (!response.ok) {
    const error = new Error("Could not check this round. Try again.");
    error.status = response.status;
    throw error;
  }
  return response.json();
}
async function restore() {
  const saved = readSaved();
  puzzle = savedRound(saved);
  guesses = Array.isArray(saved?.guesses) && saved.guesses.length <= setup.limit
    ? saved.guesses.filter(id => nodes.get(id)?.aliases) : [];
  try { result = await score(guesses); }
  catch (error) {
    if (error.status !== 400 || guesses.length === 0) throw error;
    guesses = [];
    result = await score([]);
  }
  selected = null;
  $("guess").value = "";
  hideMatches();
  resetTreeView();
  busy = false;
  draw();
  $("hint").textContent = result.answer ? "Round complete." : "";
}
function tick() {
  if (!setup || mode !== "daily") return;
  const seconds = Math.ceil((setup.resetsAt - Date.now()) / 1000);
  if (seconds <= 0) { location.reload(); return; }
  const h = Math.floor(seconds/3600), m = Math.floor(seconds%3600/60);
  $("countdown").textContent = "Next puzzle in " + h + "h " + m + "m";
}
async function start() {
  try {
    const response = await fetch("/api/puzzle");
    if (!response.ok) throw new Error("Puzzle unavailable.");
    setup = await response.json();
    nodes = new Map([politicalRoot,...setup.entries].map(n => [n.id,n]));
    prepareGraph();
    storageKey = "ideologicle.politics.v1." + (mode === "daily" ? setup.date : "endless");
    if (mode === "daily") {
      $("date").textContent = new Intl.DateTimeFormat(undefined,{month:"long",day:"numeric",year:"numeric",timeZone:"UTC"}).format(new Date(setup.date + "T12:00:00Z"));
      $("date").dateTime = setup.date;
      tick();
    }
    await restore();
    if (mode === "endless" && !readSaved()) save();
  } catch {
    $("hint").textContent = "Couldn’t load this puzzle. Check your connection and retry.";
    $("retry").hidden = false;
  }
}
$("guess-form").addEventListener("submit", async event => {
  event.preventDefault();
  if ($("submit").disabled) return;
  busy = true;
  hideMatches();
  updateControls();
  const proposed = [...guesses, selected];
  try {
    result = await score(proposed);
    guesses = proposed;
    closeReference();
    save();
    selected = null;
    $("guess").value = "";
    if (!hideEliminated.checked) resetTreeView();
    const [feedback, detail] = relationText(result.rows.at(-1));
    $("hint").textContent = result.answer ? "Round complete. The answer is " + nodes.get(result.answer.id).name + "." : feedback + ". " + detail;
  } catch (error) { $("hint").textContent = error.message; }
  busy = false;
  draw(true);
  if (!result.answer) $("guess").focus();
});
$("guess").addEventListener("input", search);
$("guess").addEventListener("keydown", event => {
  if (event.key === "Escape" && !$("options").hidden) {
    hideMatches();
    event.stopPropagation();
    return;
  }
  if (matches.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
    event.preventDefault();
    const next = event.key === "ArrowDown" ? activeOption + 1 : (activeOption < 0 ? matches.length - 1 : activeOption - 1);
    setOption((next + matches.length) % matches.length);
  } else if (event.key === "Enter" && matches.length && (activeOption >= 0 || !selected)) {
    event.preventDefault();
    select(matches[Math.max(activeOption,0)].entry.id);
  }
});
$("guess").addEventListener("blur", () => setTimeout(() => {
  if (document.activeElement !== $("guess")) hideMatches();
}, 100));
hideEliminated.addEventListener("change", () => {
  try { localStorage.setItem(filterKey, String(hideEliminated.checked)); } catch { /* Optional preference. */ }
  if (!nodes || !graph.childElementCount) return;
  drawTree(true);
  if (selected && hideEliminated.checked && !nodes.get(selected).possible) {
    selected = null;
    $("guess").value = "";
    closeReference();
    hideMatches();
    $("hint").textContent = "";
  } else if (!$("options").hidden) {
    search();
  }
  updateControls();
});

// Update clipped labels once the bars have settled, batching simultaneous transition ends.
let labelFrame = 0;
graph.addEventListener("transitionend", event => {
  if (event.propertyName !== "width" || labelFrame) return;
  labelFrame = requestAnimationFrame(() => {
    fitBarLabels();
    labelFrame = 0;
  });
});
let previousViewWidth = view.clientWidth;
new ResizeObserver(() => {
  const width = view.clientWidth;
  // Keep the same branch in view as the reference column slides in or out.
  if (!branchFrame && previousViewWidth && width && width !== previousViewWidth && treeZoom > 1) {
    const maxLeft = view.scrollWidth - width;
    if (view.scrollLeft < maxLeft) view.scrollLeft *= width / previousViewWidth;
  }
  previousViewWidth = width;
  graph.style.setProperty("--view-width", width + "px");
  if (!branchFrame) fitBarLabels();
}).observe(view);
$("tree-reset").addEventListener("click", () => {
  fitFullTree();
  view.focus({preventScroll: true});
});
$("zoom-in").addEventListener("click", () => zoomAt(treeZoom * 2));
$("zoom-out").addEventListener("click", () => zoomAt(treeZoom / 2));
$("tree").addEventListener("pointerleave", () => { $("tree-note").textContent = graphGuide; });
$("tree").addEventListener("focusout", e => {
  if (!$("tree").contains(e.relatedTarget)) $("tree-note").textContent = graphGuide;
});
$("copy-result").addEventListener("click", async () => {
  const share = $("share-text");
  try {
    await navigator.clipboard.writeText(share.value);
    $("copy-status").textContent = "Result copied.";
  } catch {
    share.hidden = false;
    share.focus();
    share.select();
    $("copy-status").textContent = "Copy the selected result.";
  }
});
$("show-result").addEventListener("click", () => $("reveal").showModal());
$("reveal").addEventListener("close", () => {
  if (result.answer) $("show-result").focus({preventScroll: true});
});
$("result-next").addEventListener("click", () => $("next").click());
$("next").addEventListener("click", () => {
  if (busy || !result.answer) return;
  if ($("reveal").open) $("reveal").close();
  puzzle = puzzle.pool === setup.entries.length
    ? {...puzzle, round: puzzle.round + 1}
    : savedRound(null);
  closeReference();
  guesses = [];
  result = { rows:[], answer:null };
  resetTreeView();
  selected = null;
  save();
  draw();
  $("hint").textContent = "";
  $("guess").focus();
});
$("retry").addEventListener("click", () => location.reload());
$("help-open").addEventListener("click", () => $("help").showModal());
$("help").addEventListener("click", event => { if (event.target !== $("help")) return;
  const box = $("help").getBoundingClientRect();
  if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) $("help").close(); });
window.addEventListener("storage", event => { if (event.key === storageKey) location.reload(); });
$(mode).setAttribute("aria-current", "page");
if (mode === "endless") {
  document.title = "Ideologicle · Endless ideology puzzle";
  $("title").textContent = "Endless ideology puzzle";
}
start();
setInterval(tick, 15000);
