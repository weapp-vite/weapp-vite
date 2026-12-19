export interface LayoutState {
  id: string;
  label: string;
  color: string | undefined;
  hasIcon: boolean;
  isStart: boolean;
}

export interface CardSize {
  width: number;
  height: number;
}

export interface ChartArrow {
  fromId: string;
  toId: string;
  label: string;
  isOnBugPath: boolean;
}

export interface PlacedCell {
  id: string;
  text: string;
  group: string;
  x: number;
  top: number;
  width: number;
  height: number;
}

export interface PlacedLink {
  fromIndex: number;
  toIndex: number;
  isUp: boolean;
  isSide: boolean;
  place: string;
  fromDx: number;
  toDx: number;
  lanes: number[];
  text: string;
  isOnBugPath: boolean;
  line: string;
  head: string;
  labelX: number;
  labelY: number;
  labelWidth: number;
}

export interface PlacedFrame {
  name: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface Cell {
  kind: "state" | "lane";
  id: string;
  text: string;
  width: number;
  height: number;
  x: number;
  above: Cell[];
  below: Cell[];
}

export interface Point {
  x: number;
  y: number;
}

export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface Curve {
  upper: Cell;
  lower: Cell;
  lanes: Cell[];
  isUp: boolean;
  isSide: boolean;
  label: string;
  isOnBugPath: boolean;
}

const CARD_HEIGHT_PX = 36;
const MIN_CARD_PX = 96;
const WIDTHS = [
  228, 198, 342, 624, 588, 776, 621, 231, 310, 310, 427, 596, 198, 404, 198, 329, 587, 339, 536,
  573, 591, 551, 549, 490, 556, 549, 198, 200, 596, 596, 596, 499, 966, 626, 618, 703, 670, 579,
  533, 717, 683, 210, 515, 594, 516, 829, 685, 732, 596, 732, 611, 588, 580, 676, 625, 931, 627,
  595, 589, 287, 329, 287, 502, 421, 207, 496, 549, 503, 549, 514, 296, 547, 524, 184, 184, 471,
  184, 807, 524, 530, 549, 549, 305, 450, 321, 524, 475, 715, 487, 475, 454, 275, 242, 275, 596,
];
const NAME_PX = 13.5;
export const SMALL_PX = 12;
const ROW_GAP_PX = 72;
const ROW_GAP_PER_STEP_PX = 12;
const MOST_COUNTED_STEPS = 10;
const CELL_GAP_PX = 44;
export const MARGIN_PX = 28;
const PORT_GAP_PX = 18;
const LANE_PX = 8;
const MOST_CROSSING_CHECKS = 150;
export const LABEL_HEIGHT_PX = 18;
const CURVE_STEPS = 16;
const LABEL_STOPS = [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78];
const FRAME_PX = 14;
const FRAME_TOP_PX = 30;
const LANE_REACH_PX = 12;
const SWEEPS = 6;

export const getWidth = (text: string, size: number) =>
  ([...text].reduce(
    (total, character) => total + (WIDTHS[character.charCodeAt(0) - 32] ?? 850),
    0,
  ) *
    size) /
  890;

const getMean = (cells: Cell[], fallback: number) =>
  cells.length === 0 ? fallback : cells.reduce((total, cell) => total + cell.x, 0) / cells.length;

const placeRow = (row: Cell[], targets: number[]) => {
  const offsets: number[] = [];
  const blocks: { total: number; count: number }[] = [];
  for (const [index, cell] of row.entries()) {
    offsets.push(
      index === 0 ? 0 : offsets[index - 1] + (row[index - 1].width + cell.width) / 2 + CELL_GAP_PX,
    );
    blocks.push({ total: targets[index] - offsets[index], count: 1 });
    while (blocks.length > 1) {
      const last = blocks[blocks.length - 1];
      const previous = blocks[blocks.length - 2];
      if (previous.total / previous.count <= last.total / last.count) break;
      previous.total += last.total;
      previous.count += last.count;
      blocks.pop();
    }
  }
  let index = 0;
  for (const block of blocks) {
    for (let placed = 0; placed < block.count; placed++, index++) {
      row[index].x = block.total / block.count + offsets[index];
    }
  }
};

// HACK: the skill writes getCurve into its page with toString, so it can't read anything outside itself.
export const getCurve = (
  upX: number,
  upBottom: number,
  lowX: number,
  lowTop: number,
  isUp: boolean,
  place: string,
  labelHeight: number,
  lanes: number[],
  isSide: boolean,
) => {
  if (isSide) {
    const dip = Math.max(upBottom, lowTop) + 56;
    return {
      line: `M${upX},${upBottom}C${upX},${dip} ${lowX},${dip} ${lowX},${lowTop + 7}`,
      head: `M${lowX - 4.5},${lowTop + 7}h9l-4.5,-7z`,
      labelX: (upX + lowX) / 2,
      labelY: dip - 10,
    };
  }
  const upY = upBottom + (isUp ? 7 : 0);
  const lowY = lowTop - (isUp ? 0 : 7);
  let line = `M${upX},${upY}`;
  let lastX = upX;
  let lastY = upY;
  for (let index = 0; index < lanes.length; index += 3) {
    const bend = (lastY + lanes[index + 1]) / 2;
    line += `C${lastX},${bend} ${lanes[index]},${bend} ${lanes[index]},${lanes[index + 1]}V${lanes[index + 2]}`;
    lastX = lanes[index];
    lastY = lanes[index + 2];
  }
  const middle = (lastY + lowY) / 2;
  const spot = lanes.length > 0 ? "lane" : place;
  const along = isUp ? 0.34 : 0.66;
  const rest = 1 - along;
  return {
    line: `${line}C${lastX},${middle} ${lowX},${middle} ${lowX},${lowY}`,
    head: isUp ? `M${upX - 4.5},${upY}h9l-4.5,-7z` : `M${lowX - 4.5},${lowY}h9l-4.5,7z`,
    labelX:
      spot === "lane"
        ? lanes[0]
        : spot === "along"
          ? upX * (rest ** 3 + 3 * rest ** 2 * along) +
            lowX * (3 * rest * along ** 2 + along ** 3) +
            (isUp ? 8 : -8)
          : (spot === "head") === isUp
            ? upX
            : lowX,
    labelY:
      spot === "lane"
        ? (lanes[1] + lanes[2]) / 2
        : spot === "along"
          ? upY * rest ** 3 + middle * 3 * rest * along + lowY * along ** 3
          : (spot === "head") === isUp
            ? upY + 8 + labelHeight / 2
            : lowY - 8 - labelHeight / 2,
  };
};

const getStepText = (curve: Curve) =>
  curve.isUp || curve.isSide ? `↑ ${curve.label}` : curve.label;

const isOverlapping = (first: Box, second: Box) =>
  first.left < second.right &&
  second.left < first.right &&
  first.top < second.bottom &&
  second.top < first.bottom;

export const getCurvePoints = (
  upX: number,
  upBottom: number,
  lowX: number,
  lowTop: number,
  isUp: boolean,
  lanes: number[],
  isSide: boolean,
) => {
  if (isSide) return [{ x: (upX + lowX) / 2, y: Math.max(upBottom, lowTop) + 46 }];
  const points: Point[] = [];
  let lastX = upX;
  let lastY = upBottom + (isUp ? 7 : 0);
  const addCurve = (toX: number, toY: number) => {
    const bend = (lastY + toY) / 2;
    for (let step = 0; step <= CURVE_STEPS; step++) {
      const along = step / CURVE_STEPS;
      const rest = 1 - along;
      points.push({
        x: lastX * (rest ** 3 + 3 * rest ** 2 * along) + toX * (3 * rest * along ** 2 + along ** 3),
        y: lastY * rest ** 3 + bend * 3 * rest * along + toY * along ** 3,
      });
    }
    lastX = toX;
    lastY = toY;
  };
  for (let index = 0; index < lanes.length; index += 3) {
    addCurve(lanes[index], lanes[index + 1]);
    for (let laneY = lanes[index + 1]; laneY < lanes[index + 2]; laneY += 12) {
      points.push({ x: lanes[index], y: laneY });
    }
    lastY = lanes[index + 2];
  }
  addCurve(lowX, lowTop - (isUp ? 0 : 7));
  return points;
};

export const getLabelBox = (
  points: Point[],
  width: number,
  cards: Box[],
  labels: Box[],
  frames: Box[],
  others: Point[][],
) => {
  const spots = LABEL_STOPS.flatMap((stop) => {
    const point = points[Math.round(stop * (points.length - 1))];
    return [
      [0, 0],
      [width / 2 + 8, 0],
      [-width / 2 - 8, 0],
      [0, -LABEL_HEIGHT_PX],
      [0, LABEL_HEIGHT_PX],
      [width / 2 + 8, -LABEL_HEIGHT_PX],
      [-width / 2 - 8, LABEL_HEIGHT_PX],
    ].map((shift): Box => ({
      left: point.x + shift[0] - width / 2,
      right: point.x + shift[0] + width / 2,
      top: point.y + shift[1] - LABEL_HEIGHT_PX / 2,
      bottom: point.y + shift[1] + LABEL_HEIGHT_PX / 2,
    }));
  });
  const reach = {
    left: Math.min(...spots.map((spot) => spot.left)),
    right: Math.max(...spots.map((spot) => spot.right)),
    top: Math.min(...spots.map((spot) => spot.top)),
    bottom: Math.max(...spots.map((spot) => spot.bottom)),
  };
  const nearCards = cards.filter((box) => isOverlapping(reach, box));
  const nearLabels = labels.filter((box) => isOverlapping(reach, box));
  const nearFrames = frames.filter((box) => isOverlapping(reach, box));
  const costs = spots.map(
    (spot, index) =>
      index +
      (index % 7 === 0 ? 0 : 45) +
      1000 * nearCards.filter((box) => isOverlapping(spot, box)).length +
      1000 * nearLabels.filter((box) => isOverlapping(spot, box)).length +
      400 * nearFrames.filter((box) => isOverlapping(spot, box)).length +
      60 *
        others.filter((other) =>
          other.some(
            (point) =>
              point.x > spot.left - 3 &&
              point.x < spot.right + 3 &&
              point.y > spot.top - 2 &&
              point.y < spot.bottom + 2,
          ),
        ).length,
  );
  return spots[costs.indexOf(Math.min(...costs))];
};

export const getChartLayout = (
  states: LayoutState[],
  arrows: ChartArrow[],
  colors: Record<string, string>,
  cardSize: CardSize | undefined,
) => {
  const cardHeight = cardSize?.height ?? CARD_HEIGHT_PX;
  const outgoing = Map.groupBy(arrows, (arrow) => arrow.fromId);
  const loops = new Set<ChartArrow>();
  const finished: string[] = [];
  const seen = new Set<string>();
  const open = new Set<string>();
  for (const root of [...states].toSorted(
    (first, second) => Number(second.isStart) - Number(first.isStart),
  )) {
    if (seen.has(root.id)) continue;
    const stack = [{ id: root.id, next: 0 }];
    seen.add(root.id);
    open.add(root.id);
    for (let frame = stack.at(-1); frame !== undefined; frame = stack.at(-1)) {
      const arrow = (outgoing.get(frame.id) ?? [])[frame.next++];
      if (arrow === undefined) {
        open.delete(frame.id);
        finished.push(frame.id);
        stack.pop();
      } else if (open.has(arrow.toId)) loops.add(arrow);
      else if (!seen.has(arrow.toId)) {
        seen.add(arrow.toId);
        open.add(arrow.toId);
        stack.push({ id: arrow.toId, next: 0 });
      }
    }
  }
  const ranks = new Map(states.map((state) => [state.id, 0]));
  for (const stateId of finished.toReversed()) {
    for (const arrow of outgoing.get(stateId) ?? []) {
      if (loops.has(arrow)) continue;
      ranks.set(arrow.toId, Math.max(ranks.get(arrow.toId) ?? 0, (ranks.get(stateId) ?? 0) + 1));
    }
  }
  const depths = new Map(states.filter((state) => state.isStart).map((state) => [state.id, 0]));
  const queue = [...depths.keys()];
  for (let index = 0; index < queue.length; index++) {
    for (const arrow of outgoing.get(queue[index]) ?? []) {
      if (depths.has(arrow.toId)) continue;
      depths.set(arrow.toId, (depths.get(queue[index]) ?? 0) + 1);
      queue.push(arrow.toId);
    }
  }
  const getStretch = (levels: Map<string, number>) =>
    arrows.reduce((total, arrow) => {
      const drop = Math.abs((levels.get(arrow.toId) ?? 0) - (levels.get(arrow.fromId) ?? 0));
      return total + (drop === 0 ? 1 : drop - 1);
    }, 0);
  const levels = getStretch(depths) * 2 < getStretch(ranks) ? depths : ranks;
  const getRank = (stateId: string) => levels.get(stateId) ?? 0;

  const rows = Array.from({ length: Math.max(...levels.values()) + 2 }, (): Cell[] => []);
  const cards = new Map(
    states.map((state) => {
      const cell: Cell = {
        kind: "state",
        id: state.id,
        text: state.label,
        width:
          cardSize?.width ??
          Math.max(
            MIN_CARD_PX,
            getWidth(state.label, NAME_PX) + (state.hasIcon ? 50 : state.color ? 42 : 26),
          ),
        height: cardHeight,
        x: 0,
        above: [],
        below: [],
      };
      rows[getRank(state.id)].push(cell);
      return [state.id, cell];
    }),
  );
  const curves: Curve[] = [];
  for (const arrow of arrows) {
    const from = cards.get(arrow.fromId);
    const target = cards.get(arrow.toId);
    if (from === undefined || target === undefined) continue;
    const drop = getRank(arrow.toId) - getRank(arrow.fromId);
    const upper = drop >= 0 ? from : target;
    const lower = drop >= 0 ? target : from;
    const top = Math.min(getRank(arrow.fromId), getRank(arrow.toId));
    const lanes = Array.from({ length: Math.max(0, Math.abs(drop) - 1) }, (_lane, index) => {
      const lane: Cell = {
        kind: "lane",
        id: "",
        text: "",
        width: LANE_PX,
        height: CARD_HEIGHT_PX,
        x: 0,
        above: [],
        below: [],
      };
      rows[top + 1 + index].push(lane);
      return lane;
    });
    const chain = drop === 0 ? [] : [upper, ...lanes, lower];
    for (const [index, cell] of chain.entries()) {
      if (index > 0) cell.above.push(chain[index - 1]);
      if (index < chain.length - 1) cell.below.push(chain[index + 1]);
    }
    curves.push({
      upper,
      lower,
      lanes,
      isUp: drop < 0,
      isSide: drop === 0,
      label: arrow.label,
      isOnBugPath: arrow.isOnBugPath,
    });
  }
  const filled = rows.filter((row) => row.length > 0);

  const orderRow = (row: Cell[], getNeighbors: (cell: Cell) => Cell[]) => {
    const means = new Map(row.map((cell) => [cell, getMean(getNeighbors(cell), cell.x)]));
    row.sort((first, second) => (means.get(first) ?? 0) - (means.get(second) ?? 0));
    for (const [index, cell] of row.entries()) cell.x = index;
  };
  for (const row of filled) for (const [index, cell] of row.entries()) cell.x = index;
  for (let sweep = 0; sweep < SWEEPS; sweep++) {
    for (const row of filled) orderRow(row, (cell) => cell.above);
    for (const row of filled.toReversed()) orderRow(row, (cell) => cell.below);
  }
  for (const row of filled) orderRow(row, (cell) => cell.above);
  const groupOf = new Map(states.map((state) => [state.id, state.color]));
  const share = new Map(
    filled.flatMap((row) =>
      row.map((cell, index): [Cell, number] => [
        cell,
        row.length === 1 ? 0.5 : index / (row.length - 1),
      ]),
    ),
  );
  const bands = Map.groupBy(
    filled.flat().filter((cell) => groupOf.get(cell.id) !== undefined),
    (cell) => groupOf.get(cell.id),
  );
  const getBand = (cell: Cell) => {
    const band = bands.get(groupOf.get(cell.id)) ?? [cell];
    return band.reduce((total, found) => total + (share.get(found) ?? 0), 0) / band.length;
  };
  for (const row of filled) {
    row.sort((first, second) => getBand(first) - getBand(second) || first.x - second.x);
    for (const [index, cell] of row.entries()) cell.x = index;
    placeRow(
      row,
      row.map(() => 0),
    );
  }
  for (let sweep = 0; sweep < SWEEPS; sweep++) {
    for (const row of filled) {
      placeRow(
        row,
        row.map((cell) => getMean(cell.above, cell.x)),
      );
    }
    for (const row of filled.toReversed()) {
      placeRow(
        row,
        row.map((cell) => getMean(cell.below, cell.x)),
      );
    }
  }
  const lanes = filled.flat();
  const cells = lanes.filter((cell) => cell.kind === "state");
  const rowOf = new Map(
    filled.flatMap((row, index) => row.map((cell): [Cell, number] => [cell, index])),
  );
  const rowTops: number[] = [];
  for (const index of filled.keys()) {
    const crossing = curves.filter((curve) => {
      const upper = rowOf.get(curve.upper) ?? 0;
      const lower = rowOf.get(curve.lower) ?? 0;
      return curve.isSide ? upper === index - 1 : upper < index && lower >= index;
    }).length;
    rowTops.push(
      index === 0
        ? 0
        : rowTops[index - 1] +
            cardHeight +
            ROW_GAP_PX +
            ROW_GAP_PER_STEP_PX * Math.min(crossing, MOST_COUNTED_STEPS),
    );
  }
  const tops = new Map(
    filled.flatMap((row, index) =>
      row.map((cell): [Cell, number] => [cell, rowTops[index] + (cardHeight - cell.height) / 2]),
    ),
  );
  const getTop = (cell: Cell) => tops.get(cell) ?? 0;

  const frames = Object.keys(colors).flatMap((name) => {
    const inside = cells.filter((cell) => groupOf.get(cell.id) === name);
    if (inside.length === 0) return [];
    const frame = {
      name,
      left: Math.min(...inside.map((cell) => cell.x - cell.width / 2)) - FRAME_PX,
      right: Math.max(...inside.map((cell) => cell.x + cell.width / 2)) + FRAME_PX,
      top: Math.min(...inside.map(getTop)) - FRAME_TOP_PX,
      bottom: Math.max(...inside.map((cell) => getTop(cell) + cell.height)) + FRAME_PX,
    };
    const isClean = cells.every(
      (cell) =>
        inside.includes(cell) ||
        cell.x + cell.width / 2 < frame.left ||
        cell.x - cell.width / 2 > frame.right ||
        getTop(cell) + cell.height < frame.top ||
        getTop(cell) > frame.bottom,
    );
    return isClean ? [frame] : [];
  });
  const legend = Object.keys(colors).filter(
    (name) =>
      states.some((state) => state.color === name) && !frames.some((frame) => frame.name === name),
  );
  const getOffset = (cell: Cell, side: Curve[], curve: Curve, getOther: (found: Curve) => Cell) =>
    (side
      .toSorted(
        (first, second) =>
          getOther(first).x - getOther(second).x || Number(first.isUp) - Number(second.isUp),
      )
      .indexOf(curve) -
      (side.length - 1) / 2) *
    Math.min(PORT_GAP_PX, (cell.width - 28) / side.length);
  const belowByCell = new Map<Cell, Curve[]>();
  const aboveByCell = new Map<Cell, Curve[]>();
  for (const curve of curves) {
    belowByCell.set(curve.upper, [...(belowByCell.get(curve.upper) ?? []), curve]);
    if (curve.isSide && curve.lower !== curve.upper) {
      belowByCell.set(curve.lower, [...(belowByCell.get(curve.lower) ?? []), curve]);
    }
    if (!curve.isSide) {
      aboveByCell.set(curve.lower, [...(aboveByCell.get(curve.lower) ?? []), curve]);
    }
  }
  const routes = curves.map((curve) => {
    const below = belowByCell.get(curve.upper) ?? [];
    const above = aboveByCell.get(curve.lower) ?? [];
    const headCount = curve.isUp ? below.length : above.length;
    const tailCount = curve.isUp ? above.length : below.length;
    const place = headCount === 1 ? "head" : tailCount === 1 ? "tail" : "along";
    const fromDx = getOffset(
      curve.upper,
      below,
      curve,
      (found) => found.lanes.at(0) ?? found.lower,
    );
    const toDx = curve.isSide
      ? 0
      : getOffset(curve.lower, above, curve, (found) => found.lanes.at(-1) ?? found.upper);
    const laneSpots = curve.lanes.flatMap((lane) => [
      lane.x,
      getTop(lane) - LANE_REACH_PX,
      getTop(lane) + lane.height + LANE_REACH_PX,
    ]);
    const upX = curve.upper.x + fromDx;
    const upBottom = getTop(curve.upper) + curve.upper.height;
    const lowX = curve.lower.x + toDx;
    const lowTop = getTop(curve.lower) + (curve.isSide ? curve.lower.height : 0);
    const shape = getCurve(
      upX,
      upBottom,
      lowX,
      lowTop,
      curve.isUp,
      place,
      LABEL_HEIGHT_PX,
      laneSpots,
      curve.isSide,
    );
    const points = getCurvePoints(upX, upBottom, lowX, lowTop, curve.isUp, laneSpots, curve.isSide);
    return { curve, place, fromDx, toDx, laneSpots, shape, points };
  });

  const cardBoxes = cells.map((cell): Box => ({
    left: cell.x - cell.width / 2 - 6,
    right: cell.x + cell.width / 2 + 6,
    top: getTop(cell) - 6,
    bottom: getTop(cell) + cell.height + 6,
  }));
  const frameBoxes = frames.map((frame): Box => ({
    left: frame.left,
    right: frame.left + getWidth(frame.name, SMALL_PX) + 12,
    top: frame.top - 22,
    bottom: frame.top,
  }));
  const labelBoxes = new Map<Curve, Box>();
  const placedLabels: Box[] = [];
  for (const route of routes.toSorted(
    (first, second) => Number(second.curve.isOnBugPath) - Number(first.curve.isOnBugPath),
  )) {
    const width = getWidth(getStepText(route.curve), SMALL_PX) + 10;
    const box = getLabelBox(
      route.points,
      width,
      cardBoxes,
      placedLabels,
      frameBoxes,
      routes.length > MOST_CROSSING_CHECKS
        ? []
        : routes.flatMap((other) => (other === route ? [] : [other.points])),
    );
    labelBoxes.set(route.curve, box);
    placedLabels.push(box);
  }

  const left =
    Math.min(
      ...lanes.map((cell) => cell.x - cell.width / 2),
      ...placedLabels.map((box) => box.left),
    ) - MARGIN_PX;
  const right =
    Math.max(
      ...lanes.map((cell) => cell.x + cell.width / 2),
      ...placedLabels.map((box) => box.right),
    ) + MARGIN_PX;
  const top = -MARGIN_PX - 24;
  const bottom = Math.max(...cells.map((cell) => getTop(cell) + cell.height)) + MARGIN_PX;

  return {
    cells: cells.map((cell): PlacedCell => ({
      id: cell.id,
      text: cell.text,
      group: groupOf.get(cell.id) ?? "",
      x: cell.x,
      top: getTop(cell),
      width: cell.width,
      height: cell.height,
    })),
    links: routes.map((route): PlacedLink => {
      const box = labelBoxes.get(route.curve) ?? { left: 0, right: 0, top: 0, bottom: 0 };
      return {
        fromIndex: cells.indexOf(route.curve.upper),
        toIndex: cells.indexOf(route.curve.lower),
        isUp: route.curve.isUp,
        isSide: route.curve.isSide,
        place: route.place,
        fromDx: route.fromDx,
        toDx: route.toDx,
        lanes: route.laneSpots,
        text: getStepText(route.curve),
        isOnBugPath: route.curve.isOnBugPath,
        line: route.shape.line,
        head: route.shape.head,
        labelX: (box.left + box.right) / 2,
        labelY: (box.top + box.bottom) / 2,
        labelWidth: box.right - box.left,
      };
    }),
    frames,
    legend,
    left,
    right,
    top,
    bottom,
  };
};
