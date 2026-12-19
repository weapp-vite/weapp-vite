---
name: tla
description: Use tla-ts to model-check TypeScript and JavaScript apps or TLA+ specs. Use to verify invariants, find race conditions, check workflows for deadlocks or liveness failures, or explain a counterexample. Optionally draw the checked states as a statechart.
---

# TLA

Use tla-ts to check app behavior with TLA+, without the JVM. Read the implementation, model the relevant behavior, run the checker, and explain each violation with its counterexample.

## Model the app

1. Read the code and tests behind the behavior you're checking. Identify the state, actions, initial conditions, and expected properties. Follow calls across files when they affect the model.
2. Check the app's TypeScript or JavaScript directly when tla-ts supports the relevant behavior. Otherwise, write a separate `[name].tla.ts` model or a `.tla` spec with a `.cfg` file. Keep each modeled action traceable to the implementation.
3. Choose finite bounds for actors, requests, queues, retries, and values. Include the failures and interleavings relevant to the behavior. State what the model leaves out.
4. Encode the expected properties as checks. Separate safety properties, which must hold in every state, from liveness properties, which require progress over time.

An action is an atomic step in the model. Split operations at boundaries where another actor can intervene. For example, model reading inventory and committing a purchase separately if the implementation permits another purchase between them. Keep them together when the implementation makes them atomic.

Use the existing project dependency when available. Otherwise, run `npx tla`, or install the package with the project's package manager. The npm package and command are both named `tla`.

## Read the docs

The rules for what tla-ts checks change between versions, so read them from the docs before you write or run a model. Don't rely on what you remember.

1. Fetch `https://tla-ts.com/llms.txt`. It links every page of the docs as Markdown.
2. Read the pages for the work in front of you:
   - [State and actions](https://tla-ts.com/docs/state-and-actions.md) says what counts as state and what counts as an action
   - [Invariants and checks](https://tla-ts.com/docs/invariants.md) covers the rules tla-ts evaluates in every state
   - [Types and bounds](https://tla-ts.com/docs/types-and-bounds.md) lists the values each type takes
   - [Temporal properties](https://tla-ts.com/docs/temporal-properties.md) covers liveness, fairness and constraints
   - [Separate models](https://tla-ts.com/docs/separate-models.md) covers `[name].tla.ts` files, classes and async code
   - [Reading a failure](https://tla-ts.com/docs/reading-a-failure.md) explains the output of a failing run
   - [Limits](https://tla-ts.com/docs/limits.md) says what a passing run doesn't tell you
   - [CLI reference](https://tla-ts.com/docs/cli.md) lists every option and exit status
   - [Checking a TLA+ spec](https://tla-ts.com/docs/checking-tla.md) covers `.tla` and `.cfg` files
3. If the docs and the installed version disagree, trust `npx tla -help` and the checker's own output.

The docs say what tla-ts does. These rules say how to use it honestly:

- Never weaken an invariant, narrow a type or add a constraint to make a run pass. Change a property only when the requirements justify it.
- Add a fairness tag only when the implementation or its environment gives that scheduling guarantee.
- A constraint limits the search and isn't a property. Say what each one leaves out.
- Keep reachable state finite. Bounds on inputs don't bound the values that actions compute.

## Run and investigate

Run the checker directly before generating a chart:

```sh
npx tla src/checkout.tla.ts -noTE
npx tla Checkout.tla -config Checkout.cfg -noTE
```

Use the command that matches the model. Keep the checker output and exit status. Read warnings about unsupported behavior, skipped exports, and the scope of the check. A parse error, unsupported operation, or unfinished search isn't a passing result.

For each violation, read the complete counterexample. Map its actions and values back to the app's code. For a liveness failure, explain the repeating cycle or stuttering that prevents progress. Distinguish an implementation defect from an inaccurate model or an unsupported assumption.

If fixing the app is in scope, add a regression test for the counterexample, fix its cause, and rerun the model and relevant tests. Correct a model only when the implementation or requirements justify the change. Preserve the failing property.

Report the checked files, properties, bounds, assumptions, and completed search statistics. Include the command and numbered steps for each violation. A passing result applies to the explored model and its bounds. Identify modeled behavior separately from code checked directly.

## Draw an optional statechart

Use a chart when requested or when it helps explain the checked behavior. `statechart.ts` runs tla-ts on a file, explores reachable states, and asks your view what to call each one. It writes these files:

- `chart.html` draws the chart, with the shortest path to each bug in red. The user can pan, zoom and drag the cards, hover a card to see its steps, and click a card to see the states behind it. `chart.svg` is the same chart as a still image.
- `chart.mmd` holds the same chart as a Mermaid `stateDiagram-v2`.
- `report.md` gives the shortest path to each rule that breaks.

### Generate the chart

1. Write a view beside the model, as described below.
2. Run the script with Node 22.18 or later:

   ```sh
   node <this skill's folder>/statechart.ts src/checkout.ts --view src/checkout-view.ts --out <scratch folder>
   ```

3. Read `report.md` and `chart.mmd`. Revise the view until the chart has about 20 arrows or fewer and reads without the code.
4. Give the path of `chart.html`, and `chart.mmd` in a `mermaid` code block. Give one line per broken rule with the numbered path from `report.md`.

The chart helper disables deadlock checking and continues after invariant violations. Its report extracts invariant violations, so use the direct checker output for deadlocks, temporal properties, and the check's final status.

### Write the view

A view is a module that names what the user sees. The script calls it once per state and once per step.

```ts
export const title = "Checkout";

export const state = (checkout) =>
  checkout.status === "cart" ? (checkout.items === 0 ? "Empty cart" : "Cart with items") : "Paid";

export const step = (action, before, after) =>
  action === "pay" && before.status === "declined" ? "you try the card again" : "you pay";

export const group = (checkout) => (checkout.status === "cart" ? "shopping" : "payment");

export const colors = { shopping: "blue", payment: "yellow" };
```

- `state(variables)` returns the state's name. States with the same name merge into one box. Return an array, such as `["Order", "Paid"]`, to draw a state inside a parent state.
- `step(action, before, after)` returns the arrow's label. Return `null` to hide a step. Without it, the arrow shows the function's name.
- `group(variables)` returns a phase. `colors` gives each phase one of `blue`, `orange`, `purple`, `yellow`, `teal`, `tan` or `pink`. The chart draws a tinted frame around a phase when its cards sit together, and colours each card's icon or dot.
- `icon(variables)` returns the name of a [Pierre icon](https://github.com/pierrecomputer/icons), such as `CreditCard` or `BoxTape`, to show on the state's card in its phase's colour. Install `@pierre/icons` in the project or the `--out` folder first. A state without an icon gets a dot.
- The variables are the file's top-level `let` and `const` values. A string is a string, a number is a number, an array and a `Set` are arrays, and a `Map` and an object are objects.

Follow these rules when you write it:

- Name a state for what the user sees or cares about, such as "Charging the card". Do not use variable names.
- Label an arrow with what happens, such as "the bank declines". Do not use function names.
- Keep a state that breaks a rule apart from the states that pass. The chart marks a box `breaks` when every state in it breaks a rule, and `mayBreak` when only some do. Split a `mayBreak` box.
- Never hide a step on a bug path. List every hidden step when you hand off.
- Make `state`, `step` and `group` depend only on their arguments.

### Read the chart

- A red box breaks a rule. The red arrows are the shortest path to it.
- A box with a red border holds some states that break a rule and some that pass.
- A step that stays inside one box is not drawn.
- The check goes on past a broken rule, so the chart shows the states after a bug too.
- A state with no step out is an end state. tla-ts does not report it as a deadlock here.
