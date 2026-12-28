'use strict';

const START = 24;
const ROUNDS = 30;
const WIDTH = START + 1;

// Values are expected profit differences, always stored from the tie winner's
// perspective. Swap capacities and negate the value to look from the other seat.
function plan(table, mine, theirs, units, priority) {
  function value(a, b) {
    return priority ? table[a * WIDTH + b] : -table[b * WIDTH + a];
  }
  const wait = value(mine, theirs);
  // Spending more units changes the whole continuation value. This makes a
  // thin margin on a big load expensive while capacity is still scarce.
  const win = mine >= units ? value(mine - units, theirs) : -Infinity;
  const lose = theirs >= units ? value(mine, theirs - units) : Infinity;

  // At margin m, winning is worth win + m. The largest competing margin
  // that beats us is m - 1 with priority, m otherwise. Maximize the smaller
  // of these outcomes at the integer nearest their intersection. If they
  // cannot fit the load, target is infinite and we can charge the ceiling.
  const edge = priority ? 1 : 0;
  const target = Math.max(1, Math.round((lose - win + edge) / 2));
  return { wait, win, lose, edge, target };
}

function bidValue(p, margin) {
  // A minimum bid with priority cannot lose.
  if (margin === p.edge) return p.win + margin;
  return Math.min(p.win + margin, p.lose - (margin - p.edge));
}

function passValue(p, limit) {
  // If we pass, the opponent can either pass too or earn the full margin.
  return Math.min(p.wait, p.lose - limit);
}

// Estimate how much future business each capacity balance is worth. Average
// over the 105 equally weighted possible next orders, including unprofitable
// ones. With no orders left, even a full truck is worth zero.
function buildValues() {
  const tables = [new Float64Array(WIDTH * WIDTH)];
  for (let n = 1; n < ROUNDS; n++) {
    const table = new Float64Array(WIDTH * WIDTH);
    for (let a = 0; a <= START; a++) {
      for (let b = 0; b <= START; b++) {
        let sum = 0;
        for (let u = 1; u <= 5; u++) {
          const p = plan(tables[n - 1], a, b, u, true);
          for (let ceiling = 8; ceiling <= 28; ceiling++) {
            const limit = ceiling - 3 * u;
            if (limit <= 0) {
              sum += p.wait;
            } else {
              const margin = Math.min(limit, p.target);
              sum += Math.max(passValue(p, limit), bidValue(p, margin));
            }
          }
        }
        table[a * WIDTH + b] = sum / (5 * 21);
      }
    }
    tables.push(table);
  }
  return tables;
}

const values = buildValues();

function decideBid(state) {
  const { orderIndex, ordersTotal, units, ceiling, myCapacity, opponentCapacity, seatPriority } = state;
  const cost = 3 * units;
  const limit = ceiling - cost;
  if (units > myCapacity || limit < 1) return null;

  // The current order is zero-based and is excluded from the future value.
  const left = Math.max(0, Math.min(ROUNDS - 1, ordersTotal - orderIndex - 1));
  const p = plan(values[left], myCapacity, opponentCapacity, units, seatPriority);
  const margin = Math.min(limit, p.target);
  if (bidValue(p, margin) < passValue(p, limit)) return null;
  return cost + margin;
}

module.exports = decideBid;
module.exports.decideBid = decideBid;

if (require.main === module) {
  // Fixed [units, ceiling] pairs, replayed in the same order with fresh trucks.
  const orders = [
    [3, 20], [1, 15], [5, 12], [2, 18], [4, 27], [1, 22],
    [2, 12], [4, 16], [3, 25], [5, 28], [1, 9], [3, 13],
    [5, 18], [2, 24], [4, 10], [1, 26], [3, 21], [2, 17],
    [4, 20], [5, 25], [2, 15], [3, 28], [1, 13], [4, 23],
    [1, 19], [2, 8], [5, 24], [3, 16], [2, 20], [1, 27],
  ];

  function midpointBid(units, ceiling, capacity) {
    const cost = 3 * units;
    if (capacity < units || ceiling <= cost) return null;
    return cost + Math.ceil((ceiling - cost) / 2);
  }

  let total = 0;
  let rivalTotal = 0;
  console.log('30 orders per leg | Strategy vs Midpoint');
  for (const seatPriority of [true, false]) {
    let myCapacity = START;
    let opponentCapacity = START;
    let mine = 0;
    let theirs = 0;
    for (const [orderIndex, [units, ceiling]] of orders.entries()) {
      const bid = decideBid({
        orderIndex, ordersTotal: orders.length, units, ceiling,
        myCapacity, opponentCapacity, seatPriority,
      });
      const other = midpointBid(units, ceiling, opponentCapacity);
      if (bid !== null && (other === null || bid < other || (bid === other && seatPriority))) {
        myCapacity -= units;
        mine += bid - 3 * units;
      } else if (other !== null) {
        opponentCapacity -= units;
        theirs += other - 3 * units;
      }
    }
    console.log(`Ties to ${seatPriority ? 'Strategy' : 'Midpoint'}: ${mine} vs ${theirs}`);
    total += mine;
    rivalTotal += theirs;
  }
  const result = total === rivalTotal ? 'Draw' : total > rivalTotal ? 'Strategy wins' : 'Midpoint wins';
  console.log(`Total: ${total} vs ${rivalTotal} | ${result}`);
}
