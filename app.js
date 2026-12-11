// Engine: personal information-gathering app. Data is stored on this device (localStorage).
const KEY = "engine.entries.v1";
const $ = (id) => document.getElementById(id);

let entries = load();
let activeTag = null;

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; }
}
function persist() { localStorage.setItem(KEY, JSON.stringify(entries)); }
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function parseTags(s) {
  return [...new Set(s.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean))];
}
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function isUrl(s) { return /^https?:\/\/\S+$/i.test(s); }
function fmt(ts) { return new Date(ts).toLocaleString(); }

// ---- Feature 1 & 4: capture with source tracking ----
$("form").addEventListener("submit", (e) => {
  e.preventDefault();
  const data = {
    title: $("title").value.trim(),
    content: $("content").value.trim(),
    source: $("source").value.trim(),
    tags: parseTags($("tags").value),
  };
  if (!data.title) return;
  const id = $("editId").value;
  if (id) {
    const ent = entries.find((x) => x.id === id);
    Object.assign(ent, data, { updated: Date.now() });
  } else {
    entries.unshift({ id: uid(), created: Date.now(), updated: Date.now(), ...data });
  }
  persist();
  resetForm();
  render();
});
$("cancelBtn").addEventListener("click", resetForm);

function resetForm() {
  $("form").reset();
  $("editId").value = "";
  $("saveBtn").textContent = "Save entry";
  $("cancelBtn").hidden = true;
}

function startEdit(id) {
  const ent = entries.find((x) => x.id === id);
  $("editId").value = id;
  $("title").value = ent.title;
  $("content").value = ent.content;
  $("source").value = ent.source;
  $("tags").value = ent.tags.join(", ");
  $("saveBtn").textContent = "Update entry";
  $("cancelBtn").hidden = false;
  window.scrollTo({ top: 0, behavior: "smooth" });
  $("title").focus();
}

function remove(id) {
  if (!confirm("Delete this entry?")) return;
  entries = entries.filter((x) => x.id !== id);
  persist();
  render();
}

// ---- Feature 2 & 3: tags, search, date filter ----
function filtered() {
  const q = $("search").value.trim().toLowerCase();
  const days = $("dateFilter").value;
  const since = days === "all" ? 0 : (() => {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (Number(days) - 1)); return d.getTime();
  })();
  return entries.filter((x) =>
    (!activeTag || x.tags.includes(activeTag)) &&
    x.created >= since &&
    (!q || [x.title, x.content, x.source, x.tags.join(" ")].join(" ").toLowerCase().includes(q))
  );
}

function renderTags() {
  const all = [...new Set(entries.flatMap((x) => x.tags))].sort();
  if (activeTag && !all.includes(activeTag)) activeTag = null;
  $("tagFilter").innerHTML = all.length
    ? all.map((t) => `<span class="tag ${t === activeTag ? "active" : ""}" data-tag="${esc(t)}">#${esc(t)}</span>`).join("")
    : `<span style="color:var(--muted);font-size:13px">Tags you add will appear here for filtering.</span>`;
}
$("tagFilter").addEventListener("click", (e) => {
  const t = e.target.dataset.tag;
  if (!t) return;
  activeTag = activeTag === t ? null : t;
  render();
});
$("search").addEventListener("input", render);
$("dateFilter").addEventListener("change", render);

function render() {
  renderTags();
  const list = filtered();
  $("count").textContent = `${list.length} of ${entries.length} entr${entries.length === 1 ? "y" : "ies"}`;
  if (!list.length) {
    $("list").innerHTML = `<div class="empty">${entries.length ? "Nothing matches your search." : "No information gathered yet. Add your first entry above."}</div>`;
    return;
  }
  $("list").innerHTML = list.map((x) => `
    <article class="card entry">
      <h3>${esc(x.title)}</h3>
      <div class="meta">
        ${fmt(x.created)}${x.updated !== x.created ? ` · edited ${fmt(x.updated)}` : ""}
        ${x.source ? ` · Source: ${isUrl(x.source) ? `<a href="${esc(x.source)}" target="_blank" rel="noopener">${esc(x.source)}</a>` : esc(x.source)}` : ""}
      </div>
      ${x.content ? `<p>${esc(x.content)}</p>` : ""}
      <div class="tags">${x.tags.map((t) => `<span class="tag" data-tag="${esc(t)}">#${esc(t)}</span>`).join("")}</div>
      <div class="actions">
        <button class="ghost" data-edit="${x.id}">Edit</button>
        <button class="ghost" data-copy="${x.id}">Copy</button>
        <button class="danger" data-del="${x.id}">Delete</button>
      </div>
    </article>`).join("");
}
$("list").addEventListener("click", (e) => {
  const d = e.target.dataset;
  if (d.edit) startEdit(d.edit);
  else if (d.del) remove(d.del);
  else if (d.copy) {
    const x = entries.find((y) => y.id === d.copy);
    navigator.clipboard?.writeText(`${x.title}\n${x.content}\n${x.source ? "Source: " + x.source : ""}`.trim());
    e.target.textContent = "Copied";
    setTimeout(() => (e.target.textContent = "Copy"), 1200);
  } else if (d.tag) {
    activeTag = d.tag; render(); window.scrollTo({ top: 0, behavior: "smooth" });
  }
});

// ---- Feature 5: export / backup ----
function download(name, text, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const stamp = () => new Date().toISOString().slice(0, 10);
$("exportBtn").addEventListener("click", () => $("exportDialog").showModal());
$("closeExport").addEventListener("click", () => $("exportDialog").close());
$("expCsv").addEventListener("click", () => {
  const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const rows = [["Title", "Information", "Source", "Tags", "Created", "Updated"]]
    .concat(filtered().map((x) => [x.title, x.content, x.source, x.tags.join("; "), new Date(x.created).toISOString(), new Date(x.updated).toISOString()]));
  download(`engine-${stamp()}.csv`, "﻿" + rows.map((r) => r.map(q).join(",")).join("\r\n"), "text/csv");
});
$("expMd").addEventListener("click", () => {
  const md = `# Engine export (${stamp()})\n\n` + filtered().map((x) =>
    `## ${x.title}\n\n*${fmt(x.created)}*${x.source ? `  \nSource: ${x.source}` : ""}${x.tags.length ? `  \nTags: ${x.tags.map((t) => "#" + t).join(" ")}` : ""}\n\n${x.content}\n`).join("\n---\n\n");
  download(`engine-${stamp()}.md`, md, "text/markdown");
});
$("expJson").addEventListener("click", () => download(`engine-backup-${stamp()}.json`, JSON.stringify(entries, null, 2), "application/json"));
$("importFile").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (!Array.isArray(data)) throw new Error();
    const have = new Set(entries.map((x) => x.id));
    const added = data.filter((x) => x && x.id && x.title && !have.has(x.id))
      .map((x) => ({ content: "", source: "", tags: [], created: Date.now(), updated: Date.now(), ...x }));
    entries = added.concat(entries).sort((a, b) => b.created - a.created);
    persist(); render();
    alert(`Restored ${added.length} entr${added.length === 1 ? "y" : "ies"}.`);
  } catch { alert("That file is not a valid Engine backup."); }
  e.target.value = "";
});

// ---- Installable app (PWA) ----
let deferred;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault(); deferred = e; $("installBtn").style.display = "inline-block";
});
$("installBtn").addEventListener("click", async () => {
  if (!deferred) return;
  deferred.prompt(); await deferred.userChoice; deferred = null;
  $("installBtn").style.display = "none";
});
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");

render();
