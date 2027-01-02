export const NEURAL_NODE_COUNT = 38;
export const NEURAL_CONNECTION_DIST = 135;
export const MAX_SYNAPSE_PULSES = 18;

export const NODE_COLORS = ['#00F0FF', '#8B5CF6', '#FF2A85', '#00F59B'] as const;
export const PULSE_COLORS = ['#00F0FF', '#A855F7', '#00F59B'] as const;

export interface NeuralNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  phase: number;
}

export interface SynapsePulse {
  fromIdx: number;
  toIdx: number;
  t: number;
  speed: number;
  color: string;
}

export function createInitialNodes(width: number, height: number): NeuralNode[] {
  'worklet';
  const safeW = Math.max(width, 320);
  const safeH = Math.max(height, 560);
  const nodes: NeuralNode[] = [];
  for (let i = 0; i < NEURAL_NODE_COUNT; i++) {
    const speed = 0.38 + (i % 5) * 0.11;
    const angle = ((i * 137.5) % 360) * (Math.PI / 180);
    nodes.push({
      x: (((i * 73 + 29) % 97) / 97) * safeW,
      y: (((i * 131 + 43) % 89) / 89) * safeH,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      r: 2 + (i % 3),
      color: NODE_COLORS[i % NODE_COLORS.length],
      phase: (i * 0.45) % (Math.PI * 2),
    });
  }
  return nodes;
}

export function stepSimulation(
  nodes: NeuralNode[],
  pulses: SynapsePulse[],
  width: number,
  height: number,
  dtScale = 1,
): void {
  'worklet';
  const safeW = Math.max(width, 320);
  const safeH = Math.max(height, 560);
  const safeScale = Math.min(Math.max(dtScale, 0.25), 2.5);

  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    n.x += n.vx * safeScale;
    n.y += n.vy * safeScale;
    n.phase += 0.035 * safeScale;

    if (n.x < 0) {
      n.x = 0;
      n.vx = Math.abs(n.vx);
    } else if (n.x > safeW) {
      n.x = safeW;
      n.vx = -Math.abs(n.vx);
    }

    if (n.y < 0) {
      n.y = 0;
      n.vy = Math.abs(n.vy);
    } else if (n.y > safeH) {
      n.y = safeH;
      n.vy = -Math.abs(n.vy);
    }
  }

  const maxPulseDistSq = NEURAL_CONNECTION_DIST * NEURAL_CONNECTION_DIST * 1.15;
  for (let p = pulses.length - 1; p >= 0; p--) {
    const pulse = pulses[p];
    pulse.t += pulse.speed * safeScale;
    const a = nodes[pulse.fromIdx];
    const b = nodes[pulse.toIdx];
    if (!a || !b || pulse.t >= 1) {
      pulses.splice(p, 1);
      continue;
    }
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (dx * dx + dy * dy > maxPulseDistSq) {
      pulses.splice(p, 1);
    }
  }

  const spawnChance = 0.35 * Math.min(safeScale, 1.5);
  if (pulses.length < MAX_SYNAPSE_PULSES && Math.random() < spawnChance) {
    const startIdx = Math.floor(Math.random() * nodes.length);
    const a = nodes[startIdx];
    const maxDistSq = NEURAL_CONNECTION_DIST * NEURAL_CONNECTION_DIST;
    for (let j = 0; j < nodes.length; j++) {
      const targetIdx = (startIdx + j + 1) % nodes.length;
      const b = nodes[targetIdx];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distSq = dx * dx + dy * dy;
      if (distSq > 900 && distSq < maxDistSq) {
        pulses.push({
          fromIdx: startIdx,
          toIdx: targetIdx,
          t: 0,
          speed: 0.022 + Math.random() * 0.022,
          color: PULSE_COLORS[(startIdx + targetIdx) % PULSE_COLORS.length],
        });
        break;
      }
    }
  }
}
