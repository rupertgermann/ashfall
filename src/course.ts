import { center, route, type Hazard, type Kind } from './world.ts'

export function createCourse(): Hazard[] {
  const hazards: Hazard[] = []
  function add(kind: Kind, s: number, offset: number, rx: number, rs: number) {
    hazards.push({ id: hazards.length, kind, s, x: center(s) + offset, rx, rs, hit: false, age: -1 })
  }
  const vent = (s: number, x: number, r = 3.6) => add('vent', s, x, r, r * 1.1)
  const bomb = (s: number, x: number, r = 3.8) => add('bomb', s, x, r, r)

  // Overlapping pools trace a diagonal stream from the bank to its tip.
  function flow(s: number, bank: 'left' | 'right', reach = 2, skew = 3) {
    const side = bank === 'left' ? -1 : 1
    add('lava', s - skew, side * 12, 4.2, 4.2)
    add('lava', s, side * (7.5 - reach / 2), 4.3, 3.4)
    add('lava', s + skew, side * (3.5 - reach), 3.5, 3)
  }

  let seed = route.seed
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }

  // Link short runs down one side with a central gap before changing sides.
  // Even at full tuck the rider only needs to cross six metres per gate.
  // Give each descent a different mix of flowing lava, vents and falling rocks.
  const lavaShare = .25 + random() * .24
  const ventShare = .28 + random() * .44
  let side = random() < .5 ? -1 : 1
  let turns = 1

  // Each special row returns the extra clear slope it needs below it.
  const specials = {
    tree(s: number) { add('tree', s, side * 7.5, 5.8, 1.1); return 0 },
    crack(s: number) { add('crack', s, side * 3.5, 7.2, 2.3); return 0 },
    avalanche(s: number) { add('avalanche', s, side * 6, 6, 6.5); return 0 },
    // The jump carries over a pool, so the ramp is also the quick way through.
    ramp(s: number) {
      const x = side * (2 + random() * 3)
      add('ramp', s, x, 2.4, 2.2)
      add('lava', s + 17, x, 3.6, 3)
      return 24
    },
    skier(s: number) {
      add('skier', s, side * (1 + random() * 4), .9, 1)
      if (random() < .3 + .5 * route.difficulty) add('skier', s + 5, -side * (4 + random() * 4), .9, 1)
      return 34
    },
    stranded(s: number) {
      add('stranded', s, -side * 7.5, 1.9, 1.9)
      const danger = random() < ventShare ? vent : bomb
      danger(s + 3, side * 2.5)
      return 0
    },
  }
  type Special = keyof typeof specials
  // Deal from a shuffled deck so every run has all of them, in a new order.
  let deck: Special[] = []
  function deal() {
    if (!deck.length) {
      deck = Object.keys(specials) as Special[]
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]]
      }
    }
    return specials[deck.pop()!]
  }

  // The first descent shows each thing on its own before mixing them.
  let s = 42
  if (route.level === 1) {
    const lessons = [
      (at: number) => { flow(at, side < 0 ? 'left' : 'right', 1, 4); return 0 },
      (at: number) => { vent(at, side * 1.5, 4); return 0 },
      (at: number) => { bomb(at, side * 2); return 0 },
      specials.ramp, specials.tree, specials.stranded, specials.crack, specials.skier, specials.avalanche,
    ]
    for (const lesson of lessons) {
      s += 45 + lesson(s)
      side *= -1
    }
  }

  while (s < route.length - 32) {
    const pressure = .55 * route.difficulty + .45 * s / route.length
    let clear = 0
    if (s > 42 && random() < .45) {
      clear = deal()(s)
      // Unlike a gate, these leave no central gap. Allow more room to cross the whole trail.
      if (random() < .5) {
        side *= -1
        clear += 10
      }
    } else {
      const skew = random() < .5 ? -3 : 3
      const bank = side < 0 ? 'left' : 'right'
      const first = random() < ventShare ? vent : bomb
      const second = first === vent ? bomb : vent
      const gap = 5 - pressure
      if (turns === 0) {
        const gate = random()
        if (gate < lavaShare) flow(s, bank, -gap, skew)
        else first(s, side * (gap + 3), 3)
        if (gate < .12) flow(s, side < 0 ? 'right' : 'left', -gap, -skew)
        else second(s + 2, -side * (gap + 3), 3)
        if (random() < .8 + .17 * pressure) side *= -1
        // The last quarter becomes a quicker slalom through alternating gaps.
        const slalom = s > route.length * .75
        turns = 1 + Math.floor(random() * (slalom ? 1.4 - .4 * pressure : 2.6 - pressure))
      } else {
        const pattern = random()
        if (s === 42 || pattern < lavaShare) {
          flow(s, bank, 1.5 + pressure + random(), skew)
        } else {
          first(s, side * (1 + random() * 1.8), 3.6 + pressure * .7)
          if (pattern < lavaShare + .12 + pressure * .34) second(s + 3, side * 9, 3)
        }
        turns--
      }
    }
    s += clear + Math.round(39.5 - 4.5 * pressure + random() * (3.25 - 2 * pressure))
  }

  return hazards.sort((a, b) => a.s - b.s)
}
