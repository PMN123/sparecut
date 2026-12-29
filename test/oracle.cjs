'use strict';

// Exhaustive reference implementation. No solver placement lists, masks, ordering
// heuristics or pruning. A feasible plan needs at most one new sheet per piece.
const assert = require('node:assert/strict');

function minimum(job) {
  const pieces = job.parts.flatMap((p, i) => Array(p.count).fill(i));
  const turns = job.parts.map(p => ({locked: 0, one: 1, free: p.count})[p.turn]);
  const boards = job.scraps.map(s => ({...s, used: new Set(s.blocked)}));

  function place(n) {
    if (n === pieces.length) return true;
    const id = pieces[n], p = job.parts[id];
    for (const b of boards) {
      for (const rotate of [false, true]) {
        if (rotate && !turns[id]) continue;
        const [w, h] = rotate ? [p.h, p.w] : [p.w, p.h];
        for (let y = 0; y + h <= b.h; y++) {
          for (let x = 0; x + w <= b.w; x++) {
            const cells = [];
            for (let j = y; j < y + h; j++)
              for (let i = x; i < x + w; i++) cells.push(j * b.w + i);
            if (cells.some(c => b.used.has(c))) continue;
            for (const c of cells) b.used.add(c);
            if (rotate) turns[id]--;
            if (place(n + 1)) return true;
            if (rotate) turns[id]++;
            for (const c of cells) b.used.delete(c);
          }
        }
      }
    }
    return false;
  }

  for (let k = 0; k <= pieces.length; k++) {
    if (place(0)) return k;
    boards.push({...job.fresh, used: new Set()});
  }
  return null;
}

// Verify the actual witness even if the solver guessed the correct objective.
function verify(job, result) {
  const boards = job.scraps.concat(Array(result.fresh).fill(job.fresh));
  const cells = boards.map(b => {
    const a = new Uint8Array(b.w * b.h);
    for (const i of b.blocked || []) a[i] = 1;
    return a;
  });
  const copies = job.parts.map(p => new Set(Array.from({length: p.count}, (_, i) => i)));
  const turned = job.parts.map(() => 0);
  for (const {part, copy, board, x, y, w, h, rotated} of result.placements) {
    assert.ok([part, copy, board, x, y, w, h].every(Number.isInteger));
    assert.ok(copies[part]?.delete(copy), 'missing or repeated piece ID');
    const p = job.parts[part], b = boards[board];
    assert.equal(typeof rotated, 'boolean');
    assert.deepEqual([w, h], rotated ? [p.h, p.w] : [p.w, p.h]);
    if (rotated) {
      turned[part]++;
      assert.ok(p.turn === 'free' || (p.turn === 'one' && turned[part] === 1));
    }
    assert.ok(b && x >= 0 && y >= 0 && x + w <= b.w && y + h <= b.h);
    for (let i = 0; i < w * h; i++) {
      const cell = (y + Math.floor(i / w)) * b.w + x + i % w;
      assert.equal(cells[board][cell]++, 0, 'overlap or damaged cell');
    }
  }
  assert.ok(copies.every(ids => ids.size === 0));
  assert.ok(cells.slice(job.scraps.length).every(sheet => sheet.includes(1)));
}

const part = (name, w, h, count, turn) => ({name, w, h, count, turn});
const job = (scraps, fresh, parts) => ({version: 1, title: 'Grid trial', unit: 'cm', scraps, fresh, parts});
const seed = 0x5eedd00d;

function run(solve) {
  let checked = 0, impossible = 0, state = seed;
  const rand = n => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) % n;
  };
  function check(input) {
    try {
      const expected = minimum(input);
      const result = solve(structuredClone(input), {limit: 2000000});
      assert.equal(result.status, expected === null ? 'impossible' : 'optimal');
      assert.equal(result.fresh, expected);
      if (expected === null) impossible++;
      else verify(input, result);
      checked++;
      return expected ?? Infinity;
    } catch (error) {
      error.message += '\nCase ' + (checked + 1) + ' ' + JSON.stringify(input);
      throw error;
    }
  }

  // Every subset of a 3 by 2 sheet, including total loss. Locking a turn
  // or adding damage must never reduce the minimum number of fresh sheets.
  const modes = ['locked', 'one', 'free'];
  const costs = [];
  for (let m = 0; m < 64; m++) {
    const blocked = [0, 1, 2, 3, 4, 5].filter(i => m & (1 << i));
    costs[m] = [1, 2, 3].flatMap(h => modes.map(turn => check(job([{w: 3, h: 2, blocked}], {w: 2, h},
      [part('Strip', 1, 2, 2, turn), part('Tab', 2, 1, 1, 'locked')]))));
    for (let t = 0; t < 9; t += 3) {
      const [locked, one, free] = costs[m].slice(t, t + 3);
      assert.ok(locked >= one && one >= free);
      if (t) assert.ok(costs[m][t - 3] >= locked);
    }
    for (const i of blocked)
      costs[m].forEach((cost, t) => assert.ok(cost >= costs[m ^ (1 << i)][t]));
  }

  // Only the second orientation fits the fresh stock. One turn cannot
  // rescue both copies unless the scrap can take the other one.
  for (const blocked of [[], [0, 2]]) {
    for (const turn of modes) {
      const actual = check(job([{w: 3, h: 2, blocked}], {w: 2, h: 3},
        [part('Note', 3, 2, 2, turn)]));
      assert.equal(actual, turn === 'locked' || (turn === 'one' && blocked.length)
        ? Infinity : blocked.length ? 2 : 1);
    }
  }

  const sheet = () => ({w: 2 + rand(3), h: 2 + rand(3)});
  const scrap = () => {
    const {w, h} = sheet();
    const blocked = Array.from({length: w * h}, (_, i) => i).filter(() => !rand(4));
    return {w, h, blocked};
  };
  const piece = (name, count) => part(name, 1 + rand(4), 1 + rand(4), count, modes[rand(3)]);
  for (let i = 0; i < 384; i++) {
    const test = job([scrap(), scrap()], sheet(), [piece('A', 1 + rand(2)), piece('B', 1)]);
    const score = check(test);
    assert.equal(check({...test, scraps: test.scraps.slice().reverse(), parts: test.parts.slice().reverse()}), score);
  }
  console.log('Oracle passed:', checked, 'comparisons,', impossible,
    'impossible, 64 damage masks, seed 0x' + seed.toString(16));
}

module.exports = {minimum, verify, run};
if (require.main === module) run(require('../solver.js').solve);
