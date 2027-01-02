import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createInitialNodes,
  MAX_SYNAPSE_PULSES,
  NEURAL_CONNECTION_DIST,
  NEURAL_NODE_COUNT,
  NODE_COLORS,
  stepSimulation,
  SynapsePulse,
} from '../src/utils/cyberNeuralSim';

describe('cyberNeuralSim worklet-safe physics simulation', () => {
  it('createInitialNodes produces 38 bounded nodes using NODE_COLORS', () => {
    const nodes = createInitialNodes(390, 844);
    assert.equal(nodes.length, NEURAL_NODE_COUNT);
    const colorSet = new Set<string>(NODE_COLORS);
    for (const node of nodes) {
      assert.ok(node.x >= 0 && node.x <= 390, `node.x out of bounds: ${node.x}`);
      assert.ok(node.y >= 0 && node.y <= 844, `node.y out of bounds: ${node.y}`);
      assert.ok(colorSet.has(node.color), `unexpected node color: ${node.color}`);
      assert.ok(node.r >= 2 && node.r <= 4);
    }
  });

  it('stepSimulation moves nodes proportionally to dtScale and bounces cleanly at boundaries', () => {
    const width = 360;
    const height = 640;
    const nodes = [
      { x: 1, y: 1, vx: -5, vy: -4, r: 2, color: NODE_COLORS[0], phase: 0 },
      { x: 359, y: 639, vx: 6, vy: 5, r: 2, color: NODE_COLORS[1], phase: 0 },
      { x: 100, y: 200, vx: 2, vy: 3, r: 2, color: NODE_COLORS[2], phase: 0 },
    ];
    const pulses: SynapsePulse[] = [];

    stepSimulation(nodes, pulses, width, height, 1);

    assert.equal(nodes[0].x, 0);
    assert.equal(nodes[0].y, 0);
    assert.ok(nodes[0].vx > 0 && nodes[0].vy > 0, 'top-left node must bounce inward');

    assert.equal(nodes[1].x, width);
    assert.equal(nodes[1].y, height);
    assert.ok(nodes[1].vx < 0 && nodes[1].vy < 0, 'bottom-right node must bounce inward');

    assert.equal(nodes[2].x, 102);
    assert.equal(nodes[2].y, 203);

    // dtScale clamping check (clamps high dtScale to 2.5)
    const prevX = nodes[2].x;
    const prevY = nodes[2].y;
    stepSimulation(nodes, pulses, width, height, 20);
    assert.equal(nodes[2].x, prevX + 2 * 2.5);
    assert.equal(nodes[2].y, prevY + 3 * 2.5);
  });

  it('spawns travelling pulses along nearby edges, removes finished/broken pulses, and caps at MAX_SYNAPSE_PULSES', () => {
    const width = 390;
    const height = 844;
    const nodes = createInitialNodes(width, height);
    const pulses: SynapsePulse[] = [
      // Almost finished pulse
      { fromIdx: 0, toIdx: 1, t: 0.99, speed: 0.05, color: '#00F0FF' },
      // Invalid broken pulse (far nodes)
      { fromIdx: 0, toIdx: 1, t: 0.1, speed: 0.01, color: '#A855F7' },
    ];
    // Force pulse[1] nodes far apart
    nodes[0].x = 10;
    nodes[0].y = 10;
    nodes[1].x = 350;
    nodes[1].y = 750;

    // Seed near nodes so spawning is guaranteed over many iterations
    for (let i = 2; i < 12; i++) {
      nodes[i].x = 100 + (i - 2) * 12;
      nodes[i].y = 100 + ((i - 2) % 3) * 20;
    }

    const origRandom = Math.random;
    Math.random = () => 0.1;
    try {
      for (let step = 0; step < 80; step++) {
        stepSimulation(nodes, pulses, width, height, 1);
        assert.ok(
          pulses.length <= MAX_SYNAPSE_PULSES,
          `pulses exceeded cap: ${pulses.length}`,
        );
      }
      assert.ok(pulses.length > 0, 'expected pulses to spawn on nearby edges');
      for (const pulse of pulses) {
        assert.ok(pulse.t >= 0 && pulse.t < 1);
        const a = nodes[pulse.fromIdx];
        const b = nodes[pulse.toIdx];
        const dist = Math.hypot(b.x - a.x, b.y - a.y);
        assert.ok(
          dist <= NEURAL_CONNECTION_DIST * Math.sqrt(1.15) + 0.01,
          `pulse exceeded break distance: ${dist}`,
        );
      }
    } finally {
      Math.random = origRandom;
    }
  });
});
