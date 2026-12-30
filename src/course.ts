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

  if (route.level === 1) {
    // Open slope. Introduce each hazard separately before combining them.
    flow(38, 'left', 1, 4)
    vent(83, 0, 4.3)
    bomb(135, 2)
    flow(186, 'right', 2, -3)
    vent(239, -7, 3)
    bomb(242, 7, 3)
    flow(295, 'left', 3)
    bomb(342, -1.5, 4.4)
    vent(393, 7, 3.3)
    vent(393, -7, 3.3)
    flow(447, 'right', 3)
    vent(491, 0)

    // Switchbacks. Pairs on opposite banks open a central line between turns.
    flow(540, 'left', 2, -4)
    bomb(584, -4)
    vent(586, -10, 2.8)
    flow(625, 'right', -4)
    bomb(627, -7, 3.1)
    flow(668, 'right', 3)
    bomb(707, 1, 4.2)
    flow(750, 'left', -4, -3)
    flow(750, 'right', -4, -3)
    vent(791, -2, 4.4)
    flow(828, 'left', 3)
    bomb(868, -7, 3.3)
    bomb(871, 7, 3.3)
    flow(911, 'right', 3, -4)
    vent(948, 1, 4)
    flow(987, 'left', -4)
    vent(990, 7, 3)
    bomb(1030, -1)
    flow(1071, 'left', 2)

    // Narrow chute. Shorter turns with a choice of lines around the central vents.
    vent(1107, 0, 3.9)
    flow(1143, 'right', -4, -3)
    bomb(1145, -7, 3.2)
    flow(1180, 'right', 3)
    bomb(1212, 2, 4.5)
    vent(1245, -7, 3)
    bomb(1247, 7, 3.2)
    flow(1280, 'left', 3, -3)
    vent(1313, -2, 4.3)
    flow(1348, 'left', -4)
    flow(1348, 'right', -4)
    bomb(1381, 0, 4.1)
    flow(1414, 'right', 3)
    vent(1446, 6, 3)
    bomb(1449, -8, 3)
    flow(1482, 'left', 2)
    vent(1515, -1, 4)
    bomb(1549, -7, 3)
    bomb(1549, 7, 3)
    flow(1584, 'right', 3, -3)
    vent(1617, 0, 4.2)

    // A broad saddle before the last series of tight gates.
    flow(1665, 'left', -5)
    bomb(1668, 8, 3.2)
    vent(1710, -2, 4)
    flow(1755, 'left', 2, -3)
    bomb(1798, -7, 3)
    vent(1801, 7, 3)
    flow(1843, 'right', 2)
    bomb(1884, 1, 4.1)
    flow(1926, 'left', -4, -3)
    flow(1926, 'right', -4)
    vent(1965, -1.5, 4)
    bomb(2001, -3, 4.3)
    vent(2004, -10, 3)
    bomb(2040, 7, 3.3)
    bomb(2042, -7, 3.3)
    flow(2079, 'right', 3)
    vent(2116, 2, 4.2)
    flow(2154, 'right', -4)
    bomb(2156, -7, 3)
    flow(2192, 'left', 3, -3)
    bomb(2229, -1, 4)
    vent(2266, -7, 3.4)
    vent(2266, 7, 3.4)
    flow(2304, 'right', 3)
    bomb(2341, 2, 4.3)
    flow(2379, 'left', -4)
    flow(2379, 'right', -4, -3)
    vent(2417, -2, 4)
    flow(2455, 'left', 3)
  } else {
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
    for (let s = 42; s < route.length - 32;) {
      const pressure = .55 * route.difficulty + .45 * s / route.length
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
      s += Math.round(39.5 - 4.5 * pressure + random() * (3.25 - 2 * pressure))
    }
  }

  return hazards.sort((a, b) => a.s - b.s)
}
