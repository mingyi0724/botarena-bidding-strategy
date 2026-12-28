import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { decideBid } = createRequire(import.meta.url)('./main.ts');
const ROUNDS = 30;
const SETS = 512;

// A separate deterministic stream for each kind of test data. Draw the
// opponent's bids before playing so both seats see the same sealed offers.
function generator(seed) {
  return (low, high) => {
    seed = (seed + 0x9e3779b9) >>> 0;
    let x = Math.imul(seed ^ (seed >>> 16), 0x21f0aaad);
    x = Math.imul(x ^ (x >>> 15), 0x735a2d97);
    x ^= x >>> 15;
    return low + Math.floor((x >>> 0) / 4294967296 * (high - low + 1));
  };
}

function checkBid(bid, state) {
  if (bid === null) return;
  const { units, ceiling, myCapacity } = state;
  if (!Number.isInteger(bid) || units > myCapacity || bid <= 3 * units || bid > ceiling) {
    assert.fail(`Invalid bid ${bid} for ${JSON.stringify(state)}`);
  }
}

function checkStrategy() {
  const base = {
    orderIndex: 0, ordersTotal: ROUNDS, units: 2, ceiling: 20,
    myCapacity: 24, opponentCapacity: 24, seatPriority: true,
  };
  assert.equal(decideBid({ ...base, myCapacity: 1 }), null);
  assert.equal(decideBid({ ...base, units: 4, ceiling: 12 }), null);
  assert.equal(decideBid({ ...base, units: 5, ceiling: 8 }), null);
  assert.equal(decideBid({ ...base, orderIndex: 29, myCapacity: 2, opponentCapacity: 1 }), 20);
  assert.equal(decideBid({ ...base, orderIndex: 29, units: 5, ceiling: 16 }), 16);
  assert.equal(decideBid({ ...base, units: 5, ceiling: 16, myCapacity: 5, opponentCapacity: 0 }), null);
  const opening = { ...base, units: 1 };
  assert.equal(decideBid({ ...opening, seatPriority: false }), decideBid(opening) - 1);

  // Enumerate the full input space, including unreachable capacity balances.
  let checks = 0;
  let bids = 0;
  for (let orderIndex = 0; orderIndex < ROUNDS; orderIndex++) {
    for (let myCapacity = 0; myCapacity <= 24; myCapacity++) {
      for (let opponentCapacity = 0; opponentCapacity <= 24; opponentCapacity++) {
        for (const { units, ceiling, seatPriority } of inputs) {
          const state = Object.freeze({
            orderIndex, ordersTotal: ROUNDS, units, ceiling,
            myCapacity, opponentCapacity, seatPriority,
          });
          const bid = decideBid(state);
          checkBid(bid, state);
          assert.equal(decideBid({ ...state }), bid, 'Identical states must give identical bids');
          if (bid !== null) bids++;
          checks++;
        }
      }
    }
  }
  assert.equal(checks, 30 * 25 * 25 * 5 * 21 * 2);
  assert.ok(bids > 0 && bids < checks);
  console.log(`PASS legality and determinism | ${checks} states | ${bids} bids, ${checks - bids} passes`);
}

const inputs = [];
for (let units = 1; units <= 5; units++) {
  for (let ceiling = 8; ceiling <= 28; ceiling++) {
    for (const seatPriority of [false, true]) inputs.push({ units, ceiling, seatPriority });
  }
}

// These references ask for a profit above cost. Clip it to what the customer
// will pay and pass only if no legal offer exists.
function reference(ask) {
  return ({ units, myCapacity, ceiling, orderIndex }) => {
    const cost = 3 * units;
    if (units > myCapacity || cost >= ceiling) return null;
    return cost + Math.min(ceiling - cost, ask(ceiling - cost, orderIndex));
  };
}

// A selective rival starts at three points per unit and adjusts its reserve
// with capacity left per order. It can pass and undercut ties.
function paced(state) {
  const { units, ceiling, myCapacity, opponentCapacity, ordersTotal, orderIndex, seatPriority } = state;
  const cost = 3 * units;
  if (myCapacity < units || ceiling <= cost) return null;
  if (opponentCapacity < units) return ceiling;
  const pace = myCapacity / (ordersTotal - orderIndex);
  const target = Math.max(1, units * (3 + 2 * (24 / ordersTotal - pace)));
  if (ceiling - cost < target) return null;
  return cost + Math.max(1, Math.round(target) - (seatPriority ? 0 : 1));
}

// Only the seeded reference sees its private sequence of offers.
const opponents = [
  ['Minimum', () => reference(() => 1)],
  ['Cost + 5', () => reference(() => 5)],
  ['Seeded uniform', orders => reference((_, index) => orders[index].offer)],
  ['Midpoint', () => reference(limit => Math.ceil(limit / 2))],
  ['Paced', () => paced],
];

function playLeg(orders, first, second, priority) {
  const capacity = [24, 24];
  const profit = [0, 0];
  for (const [orderIndex, { units, ceiling }] of orders.entries()) {
    const state = { orderIndex, ordersTotal: orders.length, units, ceiling };
    const bids = [first, second].map((bot, seat) => {
      const view = Object.freeze({
        ...state, myCapacity: capacity[seat], opponentCapacity: capacity[1 - seat],
        seatPriority: seat === priority,
      });
      const bid = bot(view);
      checkBid(bid, view);
      return bid ?? Infinity;
    });
    if (Math.min(...bids) === Infinity) continue;
    const winner = bids[0] === bids[1] ? priority : Number(bids[1] < bids[0]);
    profit[winner] += bids[winner] - 3 * units;
    capacity[winner] -= units;
    assert.ok(capacity[winner] >= 0);
  }
  return profit;
}

function duel(orders, first, second) {
  const [a, b] = playLeg(orders, first, second, 0);
  const [c, d] = playLeg(orders, first, second, 1);
  return a + c - (b + d);
}

function makeSets() {
  const order = generator(0x5ea1ed);
  const opponent = generator(0xb07a);
  return Array.from({ length: SETS }, () => Array.from({ length: ROUNDS }, () => {
    const units = order(1, 5);
    const ceiling = order(8, 28);
    const offer = opponent(1, Math.max(1, ceiling - 3 * units));
    return { units, ceiling, offer };
  }));
}

function runDuels() {
  const sets = makeSets();
  const ties = Array(ROUNDS).fill({ units: 5, ceiling: 17 });
  const minimum = reference(() => 1);
  assert.deepEqual(playLeg(ties, minimum, minimum, 0), [4, 4]);
  const one = ties.slice(0, 1);
  assert.deepEqual(playLeg(one, minimum, minimum, 0), [1, 0]);
  assert.deepEqual(playLeg(one, minimum, minimum, 1), [0, 1]);
  for (const orders of sets) assert.equal(duel(orders, decideBid, decideBid), 0);
  console.log(`PASS simulator and seat swaps | ${SETS} sets of ${ROUNDS} orders, two legs per duel`);

  const failures = [];
  for (const [name, makeBot] of opponents) {
    let wins = 0;
    let draws = 0;
    let margin = 0;
    for (const orders of sets) {
      const diff = duel(orders, decideBid, makeBot(orders));
      if (diff > 0) wins++;
      if (diff === 0) draws++;
      margin += diff;
    }
    const rate = (100 * wins / SETS).toFixed(2);
    const mean = (margin / SETS).toFixed(2);
    console.log(`${name.padEnd(15)} ${rate}% wins | W/D/L ${wins}/${draws}/${SETS - wins - draws} | avg margin ${mean}`);
    if (wins <= SETS / 2 || margin <= 0) failures.push(name);
  }
  assert.deepEqual(failures, [], 'Expected a majority of wins and a positive mean margin against each bot');
}

try {
  checkStrategy();
  runDuels();
  console.log('PASS all checks and reference duels');
} catch (error) {
  console.error('FAIL', error);
  process.exitCode = 1;
}
