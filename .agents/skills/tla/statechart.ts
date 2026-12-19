import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
// eslint-disable-next-line import/extensions
import {
  DOTS,
  drawChart,
  getCurve,
  startViewer,
  type StateDetail,
  type StepDetail,
} from "./draw.ts";

type Value = string | number | boolean | Value[] | { [key: string]: Value };
type Variables = Record<string, Value>;

interface View {
  title?: string;
  colors?: Record<string, string>;
  state?: (variables: Variables) => string | string[];
  step?: (action: string, before: Variables, after: Variables) => string | null;
  group?: (variables: Variables) => string;
  icon?: (variables: Variables) => string;
}

interface ModelState {
  id: string;
  text: string;
  lines: string[];
  variables: Variables;
  isStart: boolean;
}

interface ModelStep {
  fromId: string;
  toId: string;
  action: string;
}

interface Trace {
  rule: string;
  texts: string[];
}

const COLORS: Record<string, string> = {
  blue: "#c3e0ff",
  orange: "#f0d3bf",
  purple: "#e3d5ff",
  yellow: "#f0dcbf",
  teal: "#bfe3df",
  tan: "#e5d9ce",
  pink: "#ffcbe6",
};
const MOST_ARROWS = 20;
const STEP = /^(-?\d+) -> (-?\d+) \[label="((?:[^"\\]|\\.)*)"/;
const STATE = /^(-?\d+) \[label="((?:[^"\\]|\\.)*)"(.*)$/;
const VIOLATION = /^Error: (?:Invariant (\S+) is violated|Deadlock reached)\.$/;
const TOKEN = /\s*(<<|>>|\|->|:>|@@|[[\]{}(),]|"(?:[^"\\]|\\.)*"|[^\s[\]{}(),<>|:@"]+)/y;

const getText = (label: string) => label.replaceAll("\\n", "\n").replaceAll(/\\(.)/g, "$1");

const getAssignments = (lines: string) =>
  lines
    .trim()
    .split(/\n(?=\/\\ )/)
    .map((part) => part.replace(/^\/\\ /, "").replaceAll(/\s+/g, " "));

const readValue = (text: string): Value => {
  const tokens = [...text.matchAll(new RegExp(TOKEN.source, "g"))].map((match) => match[1]);
  let position = 0;
  const readList = (close: string): Value[] => {
    const items: Value[] = [];
    while (tokens[position] !== close && position < tokens.length) {
      items.push(read());
      if (tokens[position] === ",") position++;
    }
    position++;
    return items;
  };
  const readPairs = (close: string, arrow: string, separator: string) => {
    const pairs: Record<string, Value> = {};
    while (tokens[position] !== close && position < tokens.length) {
      const key = read();
      if (tokens[position] === arrow) position++;
      pairs[String(key)] = read();
      if (tokens[position] === separator) position++;
    }
    position++;
    return pairs;
  };
  const read = (): Value => {
    const token = tokens[position++] ?? "";
    if (token === "<<") return readList(">>");
    if (token === "{") return readList("}");
    if (token === "[") return readPairs("]", "|->", ",");
    if (token === "(") return readPairs(")", ":>", "@@");
    if (token === "TRUE" || token === "FALSE") return token === "TRUE";
    if (token.startsWith('"')) return getText(token.slice(1, -1));
    return /^-?\d+$/.test(token) ? Number(token) : token;
  };
  return read();
};

const escapeLabel = (label: string) => label.replaceAll('"', "'").replaceAll(/\s+/g, " ");

const options = parseArgs({
  allowPositionals: true,
  options: { view: { type: "string" }, out: { type: "string" } },
});
const specPath = options.positionals.at(0);
if (specPath === undefined) {
  throw new Error("Usage: statechart.ts <spec.ts|Spec.tla> [--view view.ts] [--out directory]");
}
const view: View =
  options.values.view === undefined
    ? {}
    : await import(pathToFileURL(resolve(options.values.view)).href);

const directory = mkdtempSync(join(tmpdir(), "statechart-"));
const run = spawnSync(
  "npx",
  [
    "tla",
    resolve(specPath),
    "-noTE",
    "-deadlock",
    "-continue",
    "-dump",
    "dot,actionlabels",
    join(directory, "graph.dot"),
  ],
  { encoding: "utf8", maxBuffer: 1 << 30 },
);
if (run.error) throw run.error;
const graph = readFileSync(join(directory, "graph.dot"), "utf8");
rmSync(directory, { recursive: true });

const states = new Map<string, ModelState>();
const steps: ModelStep[] = [];
for (const line of graph.split("\n")) {
  const step = STEP.exec(line);
  if (step && step[1] !== step[2]) {
    steps.push({ fromId: step[1], toId: step[2], action: getText(step[3]).replace(/\(.*$/, "") });
  }
  const state = step ? null : STATE.exec(line);
  if (!state) continue;
  const assignments = getAssignments(getText(state[2]));
  states.set(state[1], {
    id: state[1],
    text: assignments.join(", "),
    lines: assignments,
    variables: Object.fromEntries(
      assignments.map((assignment) => {
        const [name, ...value] = assignment.split(" = ");
        return [name, readValue(value.join(" = "))];
      }),
    ),
    isStart: state[3].includes("style = filled"),
  });
}

const traces: Trace[] = [];
const blocks = run.stdout.split(/\n(?=Error: (?:Invariant \S+ is violated|Deadlock reached)\.)/);
for (const block of blocks) {
  const violation = VIOLATION.exec(block.split("\n")[0]);
  if (!violation) continue;
  traces.push({
    rule: violation[1] ?? "Deadlock",
    texts: [...block.matchAll(/^State \d+: .*\n((?:.+\n)+)/gm)].map((match) =>
      getAssignments(match[1]).join(", "),
    ),
  });
}

const idsByText = new Map([...states.values()].map((state) => [state.text, state.id]));
const brokenRules = new Map<string, Set<string>>();
for (const trace of traces) {
  const endId = idsByText.get(trace.texts.at(-1) ?? "") ?? "";
  brokenRules.set(endId, (brokenRules.get(endId) ?? new Set()).add(trace.rule));
}
const bugPaths = [...Map.groupBy(traces, (trace) => trace.rule).values()].map((found) => found[0]);

const getPath = (state: ModelState) => [view.state?.(state.variables) ?? state.text].flat();
const paths = new Map([...states.values()].map((state) => [state.id, getPath(state)]));
const getKey = (stateId: string) => JSON.stringify(paths.get(stateId));
const members = Map.groupBy(states.values(), (state) => getKey(state.id));
const chartIds = new Map([...members.keys()].map((key, index) => [key, `s${index}`]));
const getChartId = (stateId: string) => chartIds.get(getKey(stateId)) ?? "";

const arrows = new Map<string, Set<string>>();
const merged = new Map<string, { from: ModelState; target: ModelState; action: string }[]>();
const hidden = new Set<string>();
for (const step of steps) {
  const from = states.get(step.fromId);
  const target = states.get(step.toId);
  if (from === undefined || target === undefined) continue;
  if (getKey(from.id) === getKey(target.id)) continue;
  const label = view.step ? view.step(step.action, from.variables, target.variables) : step.action;
  if (label === null) {
    hidden.add(step.action);
    continue;
  }
  const key = `${getChartId(from.id)} --> ${getChartId(target.id)}`;
  arrows.set(key, (arrows.get(key) ?? new Set()).add(label));
  merged.set(key, [...(merged.get(key) ?? []), { from, target, action: step.action }]);
}

const bugPathIds = new Set(
  bugPaths.flatMap((trace) => trace.texts.map((text) => getChartId(idsByText.get(text) ?? ""))),
);
const lines = ["stateDiagram-v2", "  direction TB"];
const classes: string[] = [];
const usedColors = new Set<string>();
const openParents: string[] = [];
const sorted = [...members].toSorted((first, second) => first[0].localeCompare(second[0]));
for (const [key, found] of members) {
  const chartId = chartIds.get(key) ?? "";
  const breaking = found.filter((state) => brokenRules.has(state.id));
  const groups = new Set(found.map((state) => view.group?.(state.variables)));
  const color = view.colors?.[[...groups].at(0) ?? ""];
  if (groups.size === 1 && color !== undefined && COLORS[color] !== undefined) {
    usedColors.add(color);
    classes.push(`  class ${chartId} ${color}`);
  }
  if (breaking.length > 0) {
    classes.push(`  class ${chartId} ${breaking.length === found.length ? "breaks" : "mayBreak"}`);
  } else if (bugPathIds.has(chartId)) classes.push(`  class ${chartId} bugPath`);
  if (found.some((state) => state.isStart)) lines.push(`  [*] --> ${chartId}`);
}
const declarations: string[] = [];
for (const [key] of sorted) {
  const path: string[] = JSON.parse(key);
  const parents = path.slice(0, -1);
  while (openParents.some((parent, index) => parents[index] !== parent)) {
    openParents.pop();
    declarations.push(`${"  ".repeat(openParents.length + 1)}}`);
  }
  for (const parent of parents.slice(openParents.length)) {
    declarations.push(
      `${"  ".repeat(openParents.length + 1)}state "${escapeLabel(parent)}" as p${declarations.length} {`,
    );
    openParents.push(parent);
  }
  declarations.push(
    `${"  ".repeat(openParents.length + 1)}state "${escapeLabel(path.at(-1) ?? "")}" as ${chartIds.get(key)}`,
  );
}
while (openParents.length > 0) {
  openParents.pop();
  declarations.push(`${"  ".repeat(openParents.length + 1)}}`);
}

const title = view.title ?? basename(specPath);
const chart = [
  "---",
  `title: ${title}`,
  "config:",
  "  state:",
  "    nodeSpacing: 36",
  "    rankSpacing: 40",
  "---",
  lines[0],
  lines[1],
  ...[...usedColors].map((color) => `  classDef ${color} fill:${COLORS[color]},color:#1c1c1c`),
  "  classDef breaks fill:#ffecee,stroke:#e72e3b,stroke-width:2.5px,color:#cd2834",
  "  classDef mayBreak fill:#fff3e6,stroke:#e8730c,stroke-width:2.5px,color:#b85a06",
  "  classDef bugPath stroke:#e72e3b,stroke-width:2.5px",
  ...declarations,
  ...lines.slice(2),
  ...[...arrows].map((arrow) => `  ${arrow[0]}: ${escapeLabel([...arrow[1]].join(", "))}`),
  ...classes,
  "",
].join("\n");

const getLabel = (text: string) =>
  getPath(
    states.get(idsByText.get(text) ?? "") ?? {
      id: "",
      text,
      lines: [],
      variables: {},
      isStart: false,
    },
  ).join(" / ");
const report = [
  `# ${title}`,
  "",
  traces.length === 0
    ? "No rule breaks."
    : `${bugPaths.length} ${bugPaths.length === 1 ? "rule breaks" : "rules break"}: ${bugPaths.map((trace) => trace.rule).join(", ")}.`,
  "",
  `${states.size} model states, drawn as ${members.size} chart states and ${arrows.size} arrows.`,
  ...(arrows.size > MOST_ARROWS
    ? [
        "",
        `The chart is too busy to read. Coarsen state() until it has ${MOST_ARROWS} arrows or fewer.`,
      ]
    : []),
  ...bugPaths.flatMap((trace) => [
    "",
    `## ${trace.rule}`,
    "",
    ...trace.texts.map((text, index) => `${index + 1}. ${getLabel(text)} (${text})`),
  ]),
  ...(hidden.size > 0
    ? ["", "## Hidden steps", "", ...[...hidden].map((action) => `- ${action}`)]
    : []),
  "",
].join("\n");

const bugSteps = new Set(
  bugPaths.flatMap((trace) =>
    trace.texts
      .slice(1)
      .map(
        (text, index) =>
          `${getChartId(idsByText.get(trace.texts[index]) ?? "")} --> ${getChartId(idsByText.get(text) ?? "")}`,
      ),
  ),
);
const outPath = resolve(options.values.out ?? "statechart");
mkdirSync(outPath, { recursive: true });
writeFileSync(join(outPath, "chart.mmd"), chart);
writeFileSync(join(outPath, "report.md"), report);
console.log(report);
console.log(join(outPath, "chart.mmd"));
const iconFolder = [outPath, process.cwd()]
  .flatMap((folder) =>
    folder
      .split("/")
      .map((_part, index, parts) => parts.slice(0, parts.length - index).join("/"))
      .map((parent) => join(parent, "node_modules/@pierre/icons/svg")),
  )
  .find((folder) => existsSync(folder));
const getIcon = (name: string | undefined) => {
  const path = join(iconFolder ?? "", `Icon${name}.svg`);
  if (name === undefined || !existsSync(path)) return undefined;
  const file = readFileSync(path, "utf8");
  const size = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(file);
  return {
    markup: file
      .replace(/<\/?svg[^>]*>/g, "")
      .replaceAll('fill="black"', 'fill="currentColor"')
      .trim(),
    width: Number(size?.[1] ?? 16),
    height: Number(size?.[2] ?? 16),
  };
};
const svg = drawChart(
  [...members].map((member) => {
    const breaking = member[1].filter((state) => brokenRules.has(state.id)).length;
    const groups = new Set(member[1].map((state) => view.group?.(state.variables)));
    const name: string[] = JSON.parse(member[0]);
    return {
      id: chartIds.get(member[0]) ?? "",
      label: name.join(" / "),
      color: groups.size === 1 ? [...groups].at(0) : undefined,
      icon: getIcon(view.icon?.(member[1][0].variables)),
      mark: breaking === 0 ? "none" : breaking === member[1].length ? "breaks" : "mayBreak",
      isStart: member[1].some((state) => state.isStart),
    };
  }),
  [...arrows].map((arrow) => {
    const [fromId, toId] = arrow[0].split(" --> ");
    return { fromId, toId, label: [...arrow[1]].join(", "), isOnBugPath: bugSteps.has(arrow[0]) };
  }),
  view.colors ?? {},
);
const MOST_DETAIL_STATES = 40;
const MOST_VALUES = 6;
const labelsById = new Map(
  [...members.keys()].map((key): [string, string] => {
    const name: string[] = JSON.parse(key);
    return [chartIds.get(key) ?? "", name.join(" / ")];
  }),
);
const details: Record<string, StateDetail> = Object.fromEntries(
  [...members].map((member) => {
    const chartId = chartIds.get(member[0]) ?? "";
    const rules = [
      ...new Set(member[1].flatMap((state) => [...(brokenRules.get(state.id) ?? [])])),
    ];
    const groups = new Set(member[1].map((state) => view.group?.(state.variables) ?? ""));
    const phase = groups.size === 1 ? ([...groups].at(0) ?? "") : "";
    const names = [
      ...new Set(member[1].flatMap((state) => state.lines.map((line) => line.split(" = ")[0]))),
    ];
    const getSteps = (isOutgoing: boolean) =>
      [...arrows].flatMap((arrow) => {
        const ends = arrow[0].split(" --> ");
        if (ends[isOutgoing ? 0 : 1] !== chartId) return [];
        const stateId = ends[isOutgoing ? 1 : 0];
        return [
          {
            label: [...arrow[1]].join(", "),
            stateId,
            state: labelsById.get(stateId) ?? "",
            isOnBugPath: bugSteps.has(arrow[0]),
          },
        ];
      });
    return [
      chartId,
      {
        label: labelsById.get(chartId) ?? "",
        phase,
        color: DOTS[view.colors?.[phase] ?? ""] ?? "currentColor",
        rules,
        bugPath:
          rules.length === 0
            ? []
            : (bugPaths.find((trace) => rules.includes(trace.rule))?.texts ?? []).map((text) =>
                getPath(
                  states.get(idsByText.get(text) ?? "") ?? {
                    id: "",
                    text,
                    lines: [],
                    variables: {},
                    isStart: false,
                  },
                ).join(" / "),
              ),
        variables: names.map((name) => {
          const values = [
            ...new Set(
              member[1].flatMap((state) =>
                state.lines.flatMap((line) =>
                  line.startsWith(`${name} = `) ? [line.slice(name.length + 3)] : [],
                ),
              ),
            ),
          ];
          return {
            name,
            values:
              values.length > MOST_VALUES
                ? [...values.slice(0, MOST_VALUES), `+${values.length - MOST_VALUES} more`]
                : values,
          };
        }),
        leadsTo: getSteps(true),
        reachedFrom: getSteps(false),
        states: member[1].slice(0, MOST_DETAIL_STATES).map((state) => state.lines.join("\n")),
        total: member[1].length,
      },
    ];
  }),
);
const stepDetails: Record<string, StepDetail> = Object.fromEntries(
  [...arrows].map((arrow) => {
    const [fromId, toId] = arrow[0].split(" --> ");
    const found = merged.get(arrow[0]) ?? [];
    const names = [
      ...new Set(found.flatMap((step) => step.from.lines.map((line) => line.split(" = ")[0]))),
    ];
    return [
      `${fromId} ${toId}`,
      {
        label: [...arrow[1]].join(", "),
        fromId,
        toId,
        from: labelsById.get(fromId) ?? "",
        to: labelsById.get(toId) ?? "",
        calls: [...new Set(found.map((step) => step.action))],
        total: found.length,
        changes: names.flatMap((name) => {
          const getValue = (state: ModelState) =>
            state.lines.find((line) => line.startsWith(`${name} = `))?.slice(name.length + 3) ?? "";
          const values = [
            ...new Set(
              found.flatMap((step) =>
                getValue(step.from) === getValue(step.target)
                  ? []
                  : [`${getValue(step.from)} → ${getValue(step.target)}`],
              ),
            ),
          ];
          return values.length === 0
            ? []
            : [
                {
                  name,
                  values:
                    values.length > MOST_VALUES
                      ? [...values.slice(0, MOST_VALUES), `+${values.length - MOST_VALUES} more`]
                      : values,
                },
              ];
        }),
        rules: bugPaths.flatMap((trace) =>
          trace.texts
            .slice(1)
            .some(
              (text, index) =>
                `${getChartId(idsByText.get(trace.texts[index]) ?? "")} --> ${getChartId(idsByText.get(text) ?? "")}` ===
                arrow[0],
            )
            ? [trace.rule]
            : [],
        ),
      },
    ];
  }),
);
const PAGE_DARK =
  "--background: #111110; --foreground: #eeeeec; --faint: #8a8982; --panel: #191918; --ring: rgb(238 238 236 / 0.113); --input: #3b3a37; --destructive: #ff6b6b; --success: #85e89d; color-scheme: dark;";
const escapeHtml = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const page = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
@font-face { font-family: "Allo"; src: url("https://cdn.jsdelivr.net/npm/allo-font@1.1.0/fonts/webfonts/AlloVariable.woff2") format("woff2"); font-weight: 100 900; font-display: swap; }
:root { --background: #fcfcfb; --foreground: #21201c; --faint: #74746e; --panel: #fff; --ring: rgb(33 32 28 / 0.094); --input: #dad9d6; --destructive: #dc2f3c; --success: #22863a; }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { ${PAGE_DARK} } }
:root[data-theme="dark"] { ${PAGE_DARK} }
html, body { height: 100%; }
body { margin: 0; background: var(--background); color: var(--faint); font: 14px/20px "Allo", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
.canvas { position: relative; height: 100%; min-height: 420px; overflow: hidden; cursor: grab; touch-action: none; user-select: none; }
.canvas:active { cursor: grabbing; }
.canvas > svg { position: absolute; top: 0; left: 0; transform-origin: 0 0; background: none; }
.canvas [data-cell] { cursor: grab; }
.canvas > header { position: absolute; top: 16px; left: max(16px, env(safe-area-inset-left, 0px)); z-index: 1; pointer-events: none; }
h1 { margin: 0; color: var(--foreground); font-size: 14px; font-weight: 500; line-height: 20px; }
p { margin: 0; }
.verdict { color: var(--success); }
.verdict.failed { color: var(--destructive); }
.marquee { position: absolute; z-index: 1; border: 1px solid var(--faint); border-radius: 2px; background: color-mix(in oklab, var(--faint) 12%, transparent); pointer-events: none; }
.controls { position: absolute; bottom: max(16px, env(safe-area-inset-bottom, 0px)); left: max(16px, env(safe-area-inset-left, 0px)); z-index: 1; display: flex; flex-direction: column; overflow: hidden; border-radius: 8px; background: var(--panel); box-shadow: 0 0 0 1px var(--ring); }
.controls button { width: 32px; height: 32px; border: 0; background: none; color: var(--faint); font-size: 16px; line-height: 1; cursor: pointer; }
.controls button:hover { color: var(--foreground); }
.controls button + button { box-shadow: 0 -1px 0 var(--ring); }
.detail { position: absolute; top: 0; right: 0; bottom: 0; z-index: 2; display: flex; flex-direction: column; box-sizing: border-box; width: 352px; max-width: 100%; border-left: 1px solid var(--ring); background: var(--background); font-size: 14px; line-height: 20px; cursor: auto; user-select: text; }
.detail > header { display: flex; flex-shrink: 0; align-items: center; justify-content: space-between; height: 44px; padding: 0 6px 0 16px; border-bottom: 1px solid var(--ring); }
.detail h2, .detail h3 { margin: 0; color: var(--foreground); font-size: 14px; font-weight: 500; line-height: 20px; }
[hidden] { display: none !important; }
.detail .rows.changes { gap: 8px; }
.detail .rows.changes dd { white-space: pre-wrap; }
.detail-close { display: grid; place-items: center; width: 32px; height: 32px; border: 0; border-radius: 6px; background: none; color: var(--faint); cursor: pointer; }
.detail-close:hover { color: var(--foreground); }
.detail-body { display: flex; flex: 1; flex-direction: column; gap: 24px; min-height: 0; padding: 16px; overflow-y: auto; }
.detail section { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.detail section > header { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.detail .count { font-variant-numeric: tabular-nums; }
.detail .line { display: flex; gap: 6px; align-items: center; margin: 0; }
.detail .line.broken { color: var(--destructive); }
.detail .dot { flex-shrink: 0; width: 7px; height: 7px; border-radius: 50%; }
.detail ul, .detail ol { margin: 0; padding: 0; list-style: none; font-size: 12px; line-height: 16px; }
.detail .box { display: block; box-sizing: border-box; max-width: 100%; padding: 2px 8px; overflow: hidden; border: 1px solid var(--ring); border-radius: 6px; background: var(--panel); color: var(--foreground); font: 12px/16px "Geist Mono Variable", "Geist Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; text-align: left; text-overflow: ellipsis; white-space: nowrap; }
.detail button.box { cursor: pointer; }
.detail button.box:hover { border-color: var(--input); }
.detail .box.failing { border-color: transparent; background: color-mix(in oklab, var(--destructive) 15%, transparent); color: var(--destructive); }
.detail .call { display: block; height: 24px; line-height: 24px; white-space: nowrap; }
.detail .bug > .call { color: var(--destructive); }
.detail .tree { padding-left: 20px; }
.detail .tree li { position: relative; display: flex; flex-direction: column; align-items: flex-start; min-width: 0; }
.detail .tree li::before { content: ""; position: absolute; top: 0; left: -16px; width: 12px; height: 35px; border: solid var(--input); border-width: 0 0 1px 1px; }
.detail .tree li:last-child::before { border-bottom-left-radius: 6px; }
.detail .tree li:not(:last-child)::after { content: ""; position: absolute; top: 35px; bottom: 0; left: -16px; border-left: 1px solid var(--input); }
.detail .chain li { display: flex; flex-direction: column; align-items: flex-start; min-width: 0; }
.detail .chain li + li::before { content: ""; width: 1px; height: 12px; margin: 0 0 0 12px; background: var(--input); }
.detail .chain li + li .box { position: relative; }
.detail .chain li + li .box::before { content: ""; position: absolute; top: -6px; left: 8px; border: solid transparent; border-width: 5px 3.5px 0; border-top-color: var(--input); }
.detail dl { display: grid; grid-template-columns: fit-content(45%) minmax(0, 1fr); gap: 4px 14px; margin: 0; font: 12px/16px "Geist Mono Variable", "Geist Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.detail dt { overflow-wrap: anywhere; }
.detail dd { margin: 0; color: var(--foreground); overflow-wrap: anywhere; }
.detail dd.varies { color: var(--faint); }
.detail .rows { display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; }
.detail .rows .box { width: fit-content; }
</style>
<div class="canvas">
<header>
<h1>${escapeHtml(title)}</h1>
${
  bugPaths.length === 0
    ? '<p class="verdict">✓ No error found</p>'
    : bugPaths
        .map((trace) => `<p class="verdict failed">✕ ${escapeHtml(trace.rule)} breaks</p>`)
        .join("\n")
}
<p>${states.size} states checked, drawn as ${members.size}</p>
</header>
${svg}
<aside class="detail" hidden>
<header><h2>State</h2><button type="button" class="detail-close" aria-label="Close"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/></svg></button></header>
<div class="detail-body"></div>
</aside>
<div class="controls">
<button type="button" class="zoom-in" aria-label="Zoom in">+</button>
<button type="button" class="zoom-out" aria-label="Zoom out">&minus;</button>
<button type="button" class="fit" aria-label="Fit to view">&#x26F6;</button>
</div>
</div>
<script>(${startViewer.toString()})(document, ${getCurve.toString()}, ${JSON.stringify(details).replaceAll("<", "\\u003c")}, ${JSON.stringify(stepDetails).replaceAll("<", "\\u003c")})</script>
</html>
`;
writeFileSync(join(outPath, "chart.svg"), svg);
writeFileSync(join(outPath, "chart.html"), page);
console.log(join(outPath, "chart.html"));
