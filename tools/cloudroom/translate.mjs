/**
 * Finds what Cloudroom shows without a Russian entry and adds translations.
 *
 *   node tools/cloudroom/translate.mjs collect [--work DIR]   → DIR/in/NN.tsv
 *   node tools/cloudroom/translate.mjs check   [--work DIR]   checks DIR/out/NN.tsv
 *   node tools/cloudroom/translate.mjs merge   [--work DIR]   → dict/ru, skip.json
 *
 * The work folder is `work-cloudroom/` by default. See CLOUDROOM.md.
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
process.chdir(root);
const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const work = path.resolve(option("--work", "work-cloudroom"));
const SKIP = "tools/cloudroom/skip.json";
const PATTERNS = "dict/ru/patterns.json";
const { normalizeKey } = await import(pathToFileURL(path.join(root, "tools", "snapshot.mjs")).href);
const json = (file, fallback) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : fallback);
const save = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 1) + "\n");
const tsv = (file) => fs.readFileSync(file, "utf8").replace(/\r/g, "").split("\n").filter(Boolean).map((line) => line.split("\t"));
const escape = (text) => text.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/\t/g, "\\t");
const unescape = (text) => text.replace(/\\([\\nt])/g, (_, c) => (c === "n" ? "\n" : c === "t" ? "\t" : "\\"));
const slots = (text) => [...new Set(text.match(/\{(?:n|name)\d*\}/g) ?? [])].sort().join();
const shapeOf = (en) => en.split("|")[0].replace(/\{\w+\}/g, "{}");

/** English keys with a Russian entry. */
function knownStrings() {
  const files = fs.readdirSync("dict/ru/src").filter((f) => f.endsWith(".json")).map((f) => `dict/ru/src/${f}`);
  return new Set([...files, "dict/ru/core.json"].flatMap((f) => json(f).map((e) => normalizeKey(e.en))));
}

/** A template such as "Edit {name}" also matches other people's text and translates half of it. */
function tooBroad(en) {
  return en.split("|").some((e) => {
    const edge = /^\{name\d*\}(?! ·|:)|(?<!: |· )\{name\d*\}[.…?!)]*$/.test(e);
    return edge && (e.replace(/\{\w+\}/g, " ").match(/[A-Za-z’'-]+/g) ?? []).length <= 3;
  });
}
const refused = (en, ru) => tooBroad(en) || /\}\{/.test(en + ru) || /\b(your|this|a|an) \{name/i.test(en) || /\{name\d*\}s\b/.test(en);

async function collect() {
  const status = JSON.parse(execSync("room-cli status --json", { encoding: "utf8" }));
  const server = option("--server", status.serverUrl);
  // …/room-runtime/host-daemon/dist/room-cli → …/room-runtime/server/dist
  const cli = execSync(process.platform === "win32" ? "where room-cli" : "command -v room-cli", { encoding: "utf8" }).split(/\r?\n/)[0].trim();
  const dist = path.resolve(option("--dist", path.join(path.dirname(fs.realpathSync(cli)), "..", "..", "server", "dist")));
  const plugins = path.join(dist, "builtin-plugins");
  if (!fs.existsSync(plugins)) throw new Error(`no built-in plugins in ${dist}; pass --dist <…/room-runtime/server/dist>`);
  for (const dir of ["app", "in", "out"]) fs.rmSync(path.join(work, dir), { recursive: true, force: true });
  const assets = path.join(work, "app", "app", "dist", "assets");
  for (const dir of [assets, path.join(work, "in"), path.join(work, "out")]) fs.mkdirSync(dir, { recursive: true });

  const seen = new Set();
  const queue = ["/"];
  while (queue.length > 0) {
    await Promise.all(queue.splice(0, 8).map(async (url) => {
      const response = await fetch(server + url);
      if (!response.ok || (url !== "/" && /html/.test(response.headers.get("content-type") ?? ""))) return;
      const text = await response.text();
      if (url !== "/") fs.writeFileSync(path.join(assets, path.basename(url)), text);
      for (const [, name] of text.matchAll(/(?:\/?assets\/|\.\/)([\w.~-]+\.js)\b/g)) {
        if (!seen.has(name)) { seen.add(name); queue.push(`/assets/${name}`); }
      }
    }));
  }
  const copy = path.join(work, "app", "server", "dist", "builtin-plugins");
  fs.cpSync(plugins, copy, { recursive: true });
  for (const plugin of fs.readdirSync(copy)) {
    const file = path.join(copy, plugin, "package.json");
    const manifest = json(file, null);
    if (manifest?.room && !manifest.bb) save(file, { ...manifest, bb: manifest.room });
  }

  const { extractSnapshot } = await import(pathToFileURL(path.join(root, "tools", "extract-strings.mjs")).href);
  const snapshot = extractSnapshot(path.join(work, "app"));
  const rows = (list) => list.map((x) => (typeof x === "string" ? JSON.parse(x) : x));
  const skip = json(SKIP, { strings: [], templates: [] });
  const strings = knownStrings();
  for (const file of ["dict/exclude.json", "dict/source/not-ui.json"]) for (const e of json(file, [])) strings.add(normalizeKey(e.en ?? e));
  for (const text of skip.strings) strings.add(text);
  const shapes = new Set(skip.templates);
  for (const line of fs.readFileSync("dict/source/bb-templates.jsonl", "utf8").split("\n").filter(Boolean)) shapes.add(JSON.parse(line).shape);
  for (const entry of json(PATTERNS)) shapes.add(shapeOf(entry.en));

  // Validation texts of the bundled zod library in 40 languages, emoji names: not interface text.
  const zod = new Set("ipv4 ipv6 cidrv4 cidrv6 base64 base64url json_string e164 jwt template_literal duration date time datetime credit_card enum regex uuid nanoid guid cuid cuid2 ulid xid ksuid lowercase uppercase mac array set map nan".split(" "));
  const shown = (row, text) =>
    row.where.some((w) => !/^plugin:.*\/(server|host)|^server$/.test(w)) &&
    !/emoji-data|theme-preview/.test(row.where[0]) &&
    !/[^\x00-\x7F‘’“”…—–·×→←↑↓⌘⇧⌥•©✓✕∞]/.test(text) &&
    row.where.filter((w) => /^plugin:.*\/app$/.test(w)).length < 6 &&
    !(/^plugin:.*\/app$/.test(row.where[0]) && row.as?.some((a) => zod.has(a)));
  const list = [
    ...rows(snapshot.strings).filter((r) => !strings.has(normalizeKey(r.en)) && shown(r, r.en) && /[a-z]{2}/.test(r.en)).map((r) => ({ kind: "S", row: r, text: r.en })),
    ...rows(snapshot.templates).filter((r) => !shapes.has(r.shape) && shown(r, r.shape) && /[a-z]{3}/.test(r.shape.replace(/\{\}/g, ""))).map((r) => ({ kind: "T", row: r, text: r.shape })),
  ].sort((a, b) => (a.row.where[0] < b.row.where[0] ? -1 : a.row.where[0] > b.row.where[0] ? 1 : 0));
  const lines = list.map((x, i) => [x.kind + (i + 1), `${x.row.where[0].replace(/^plugin:/, "")}/${x.row.as?.[0] ?? ""}`, escape(x.text)].join("\t"));
  let files = 0;
  for (let i = 0; i < lines.length; i += 130) fs.writeFileSync(path.join(work, "in", `${String(++files).padStart(2, "0")}.tsv`), lines.slice(i, i + 130).join("\n") + "\n");
  console.log(`${lines.length} untranslated labels in ${files} files: ${path.join(work, "in")}`);
}

function check() {
  const problems = [];
  for (const file of fs.readdirSync(path.join(work, "in")).sort()) {
    const out = path.join(work, "out", file);
    if (!fs.existsSync(out)) { problems.push(`${file}: no output file`); continue; }
    const input = new Map(tsv(path.join(work, "in", file)).map((r) => [r[0], r[2]]));
    const seen = new Set();
    for (const row of tsv(out)) {
      const [id] = row;
      const en = input.get(id);
      const say = (text) => problems.push(`${file} ${id}: ${text}`);
      if (en === undefined || seen.has(id)) { say("unknown id, or twice"); continue; }
      seen.add(id);
      if (row.length === 2 && row[1] === "-") continue;
      if (id[0] === "S") {
        const ru = row[1];
        if (row.length !== 2) { say("needs 2 columns"); continue; }
        if (en.includes("Cloudroom") !== ru.includes("Cloudroom")) say("Cloudroom lost or added");
        if (/…$/.test(en) !== /…$/.test(ru)) say("trailing …");
        if (!/[а-яё]/i.test(ru) && ru !== en) say("no Russian");
        continue;
      }
      if (row.length !== 3) { say('needs 3 columns or "-"'); continue; }
      const forms = row[2].split("|");
      if (row[1].includes("{}") || row[2].includes("{}")) say("{} must be {n} or {name}");
      if ([...row[1].split("|"), ...forms].some((x) => slots(x) !== slots(row[1].split("|")[0]))) say("slots differ");
      if (![1, 3].includes(forms.length)) say("Russian needs 1 or 3 forms");
    }
    for (const id of input.keys()) if (!seen.has(id)) problems.push(`${file} ${id}: missing`);
  }
  console.log(problems.length === 0 ? "OK" : `${problems.slice(0, 60).join("\n")}\nPROBLEMS: ${problems.length}`);
  return problems.length === 0;
}

function merge() {
  if (!check()) process.exit(1);
  const strings = knownStrings();
  const patterns = json(PATTERNS);
  const templates = new Set(patterns.flatMap((p) => p.en.split("|")));
  const skip = json(SKIP, { strings: [], templates: [] });
  const added = [];
  const addedTemplates = [];
  for (const file of fs.readdirSync(path.join(work, "in")).sort()) {
    const input = new Map(tsv(path.join(work, "in", file)).map((r) => [r[0], r]));
    for (const row of tsv(path.join(work, "out", file))) {
      const [, where, source] = input.get(row[0]);
      const text = unescape(source);
      if (row[0][0] === "S") {
        const en = normalizeKey(text);
        const ru = unescape(row[1]);
        if (row[1] === "-" || ru === en) skip.strings.push(en);
        else if (!strings.has(en)) { strings.add(en); added.push({ en, ru, context: where }); }
      } else if (row[1] === "-") skip.templates.push(text);
      else {
        const [en, ru] = [unescape(row[1]), unescape(row[2])];
        if (refused(en, ru)) skip.templates.push(text);
        else if (!en.split("|").some((e) => templates.has(e))) { en.split("|").forEach((e) => templates.add(e)); addedTemplates.push({ en, ru }); }
      }
    }
  }
  if (added.length > 0) save(`dict/ru/src/cloudroom-${new Date().toISOString().slice(0, 10)}.json`, added);
  if (addedTemplates.length > 0) fs.writeFileSync(PATTERNS, fs.readFileSync(PATTERNS, "utf8").replace(/\s*\]\s*$/, `,\n${addedTemplates.map((p) => `  ${JSON.stringify(p)}`).join(",\n")}\n]\n`));
  save(SKIP, { strings: [...new Set(skip.strings)].sort(), templates: [...new Set(skip.templates)].sort() });
  console.log(`added ${added.length} strings, ${addedTemplates.length} templates. Next: npm run dict, then the tests`);
}

const command = { collect, check: () => { if (!check()) process.exitCode = 1; }, merge }[args[0]];
if (command === undefined) { console.error("usage: node tools/cloudroom/translate.mjs collect|check|merge [--work DIR]"); process.exit(2); }
await command();
