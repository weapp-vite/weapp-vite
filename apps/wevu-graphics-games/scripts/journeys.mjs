const buy = [100, 599]
const sell = [260, 599]
const next = [180, 659]
const gather = [100, 599]
const eat = [100, 659]
const wood = [260, 599]
const fire = [260, 659]

const dungeonTile = (size, left) => ([x, y]) => [left + (x + 0.5) * size, 180 + (y + 0.5) * size]
const dungeonExit = [[1, 2], [1, 3], [1, 4], [1, 5], [2, 5], [3, 5], [4, 5], [5, 5], [5, 4], [5, 3], [5, 2], [5, 1]]
const dungeonTrap = [[2, 1], [3, 1], [3, 2], [3, 3], [4, 3], [5, 3], [5, 2]]
const dungeonLowTorch = [[1, 2], [1, 3], [1, 4], [1, 5], [2, 5], [1, 5], [2, 5]]

const spireCard = index => [72 + 108 * index, 410]
const spirePass = [180, 510]
const hearthCard = index => [72 + 108 * index, 406]
const hearthLane = index => [72 + 108 * index, 296]
const hearthPass = [180, 516]
const challenge = [100, 493]
const allow = [260, 493]
const tavernNext = [180, 493]
const tavernLeft = [72, 386]
const tavernMiddle = [180, 386]
const poker = [50, 115, 180, 245, 310].map(x => [x, 330])
const pokerDiscard = [100, 485]
const pokerPlay = [260, 485]

const left = [68, 556]
const right = [180, 556]
const strike = [292, 556]
const target = index => [71 + 109 * (index % 3), 242 + 100 * Math.floor(index / 3)]
const reload = [180, 580]
const volley = indices => indices.map(target)

// 360 × 720，扣掉上方 64、下方 20 的安全区；从航图选第一站，保证读档后也能重游。
const firstPort = [[98, 659], [66, 554], [180, 652]]
export const journeys = {
  fleet: {
    play: [...firstPort, [188, 334], 144, [180, 472], 185],
    firstActionCount: 4,
    expected: { phase: 'won', score: 7 },
    restart: [244, 472],
    restartPhase: 'ready',
    alternate: { play: [...firstPort, 205], expected: { phase: 'lost', score: 0 }, savedRecord: 1 },
  },
  tanks: {
    play: Array.from({ length: 24 }, (_, i) => [
      ...(i % 4 === 0 ? [[i % 8 === 0 ? 270 : 90, 480]] : []),
      [285, 630],
      12,
    ]).flat(),
    expected: { phase: 'won', score: 800 },
    restart: [180, 440],
    restartPhase: 'ready',
    alternate: { play: [[180, 480], 400], expected: { phase: 'lost', score: 0 } },
  },
  monument: {
    play: [[138, 360], 4, [205, 341], 16, [227, 345], [247, 281], 16],
    expected: { phase: 'won', score: 2 },
    firstActionCount: 2,
    restart: [180, 540],
    alternate: { play: [[205, 341], 16], expected: { phase: 'lost', score: 0 } },
  },
  kart: {
    play: [[55, 595], 50, [305, 595], 30, [180, 595], 28, [305, 595], 55],
    expected: { phase: 'won', score: 100 },
    restart: [180, 595],
    restartPhase: 'ready',
    firstActionCount: 2,
    alternate: { play: [[180, 595], 32], expected: { phase: 'lost', score: 17 } },
  },
  architecture: {
    play: [[181, 478], [149, 483], [149, 483], [149, 483], [268, 478], [94, 478]],
    expected: { phase: 'won', score: 3 },
    restart: [180, 540],
    alternate: { play: [[94, 478], [94, 478], [94, 478]], expected: { phase: 'lost', score: 0 } },
  },
  anime: {
    emptyBasket: sell,
    play: [buy, buy, buy, next, sell, sell, sell, next, buy, buy, buy, next, sell, sell, sell, next, buy, buy, buy, next],
    expected: { phase: 'won', score: 72 },
    restart: next,
    alternate: { play: [next, buy, buy, buy, next, next, next, next], expected: { phase: 'lost', score: 39 } },
  },
  dungeon: {
    play: dungeonExit.map(dungeonTile(44, 26)),
    resizedPlay: dungeonExit.map(dungeonTile(38, 17.5)),
    lowTorchPlay: dungeonLowTorch.map(dungeonTile(44, 26)),
    expected: { phase: 'won', score: 80 },
    restart: [180, 565],
    alternate: { play: dungeonTrap.map(dungeonTile(44, 26)), expected: { phase: 'lost', score: 0 } },
  },
  spire: {
    play: [spireCard(2), spireCard(1), spirePass, spireCard(0), spireCard(1), spireCard(2), spirePass, spireCard(1)],
    expected: { phase: 'won', score: 42 },
    restart: spirePass,
    alternate: { play: [spirePass, spirePass, spirePass], expected: { phase: 'lost', score: 0 } },
  },
  hearth: {
    play: [
      hearthCard(0),
      hearthLane(0),
      hearthCard(0),
      hearthLane(2),
      hearthPass,
      hearthCard(0),
      hearthLane(1),
      hearthPass,
      hearthCard(2),
      hearthLane(2),
      hearthCard(0),
      hearthLane(1),
      hearthPass,
      hearthPass,
    ],
    expected: { phase: 'won', score: 12 },
    restart: hearthPass,
    alternate: { play: [hearthPass, hearthPass, hearthPass], expected: { phase: 'lost', score: 0 } },
  },
  tavern: {
    play: [challenge, tavernNext, tavernLeft, tavernNext, allow, tavernNext, tavernLeft],
    expected: { phase: 'won', score: 3 },
    restart: tavernNext,
    alternate: {
      play: [allow, tavernNext, tavernMiddle, tavernNext, challenge, tavernNext, tavernLeft, tavernNext, allow, tavernNext, tavernMiddle],
      expected: { phase: 'lost', score: 1 },
    },
  },
  joker: {
    play: [...poker.slice(0, 4), pokerDiscard, ...poker, pokerPlay, poker[2], poker[3], pokerPlay],
    expected: { phase: 'won', score: 268 },
    restart: [180, 485],
    alternate: { play: [poker[0], pokerPlay, poker[0], pokerPlay, poker[0], pokerPlay], expected: { phase: 'lost', score: 27 } },
  },
  survival: {
    play: [next, gather, eat, wood, wood, fire, 281],
    expected: { phase: 'won', score: 11 },
    restart: next,
    alternate: { play: [next, 161], expected: { phase: 'lost', score: 10 } },
  },
  dnf: {
    play: [right, strike, left, 7, strike, left, 7, strike, 7, strike, right, right, right, 7, strike, 7, strike],
    expected: { phase: 'won', score: 400 },
    restart: right,
    restartPhase: 'ready',
    alternate: { play: [strike, 100], expected: { phase: 'lost', score: 0 } },
  },
  training: {
    play: [...volley([0, 4, 8]), reload, 13, ...volley([1, 3, 5]), reload, 13, ...volley([7, 0, 2]), reload, 13, ...volley([4, 6, 8])],
    expected: { phase: 'won', score: 1200 },
    restart: reload,
    restartPhase: 'ready',
    alternate: { play: [...volley([1, 1, 1, 0]), 139, reload, 11], expected: { phase: 'lost', score: 0 } },
  },
}

export function hasDungeonRecord({ pixelRatio, topInset }) {
  const canvas = document.querySelector('canvas')
  const context = canvas?.getContext('2d')
  if (!context || canvas.width < 2 || canvas.height < (topInset + 72) * pixelRatio) {
    return false
  }
  const half = Math.floor(canvas.width / 2)
  const { data } = context.getImageData(half, (topInset + 50) * pixelRatio, half, 22 * pixelRatio)
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] === 164 && data[i + 1] === 226 && data[i + 2] === 187) {
      return true
    }
  }
  return false
}
