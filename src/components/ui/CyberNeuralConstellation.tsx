import React, { useEffect, useRef } from 'react';
import {
  createInitialNodes,
  NEURAL_CONNECTION_DIST,
  NeuralNode,
  stepSimulation,
  SynapsePulse,
} from '../../utils/cyberNeuralSim';

export interface CyberNeuralConstellationProps {
  isDark: boolean;
  isActive: boolean;
}

interface WebCanvas2DContext {
  clearRect(x: number, y: number, w: number, h: number): void;
  save(): void;
  restore(): void;
  scale(x: number, y: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, r: number, startAngle: number, endAngle: number): void;
  stroke(): void;
  fill(): void;
  strokeStyle: string;
  fillStyle: string;
  lineWidth: number;
  shadowColor: string;
  shadowBlur: number;
  globalAlpha: number;
}

interface WebCanvasElement {
  width: number;
  height: number;
  clientWidth: number;
  clientHeight: number;
  parentElement?: { clientWidth: number; clientHeight: number } | null;
  getContext(contextId: '2d'): WebCanvas2DContext | null;
}

function drawFrame(
  ctx: WebCanvas2DContext,
  canvas: WebCanvasElement,
  nodes: NeuralNode[],
  pulses: SynapsePulse[],
  dpr: number,
  dark: boolean,
): void {
  const maxLineAlpha = dark ? 0.34 : 0.24;
  const maxDistSq = NEURAL_CONNECTION_DIST * NEURAL_CONNECTION_DIST;

  ctx.save();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.scale(dpr, dpr);

  // 1. Dynamic geometric connection lines between nodes within 135px
  ctx.shadowBlur = 0;
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i];
    for (let j = i + 1; j < nodes.length; j++) {
      const b = nodes[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distSq = dx * dx + dy * dy;
      if (distSq < maxDistSq) {
        const dist = Math.sqrt(distSq);
        const ratio = 1 - dist / NEURAL_CONNECTION_DIST;
        const alpha = (ratio * maxLineAlpha).toFixed(3);
        ctx.strokeStyle =
          (i + j) % 2 === 0
            ? `rgba(0, 240, 255, ${alpha})`
            : `rgba(139, 92, 246, ${alpha})`;
        ctx.lineWidth = 0.8 + ratio * 0.65;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
  }

  // 2. Travelling synapse electric pulses shooting along connection lines
  for (let p = 0; p < pulses.length; p++) {
    const pulse = pulses[p];
    const a = nodes[pulse.fromIdx];
    const b = nodes[pulse.toIdx];
    if (!a || !b) continue;
    const px = a.x + (b.x - a.x) * pulse.t;
    const py = a.y + (b.y - a.y) * pulse.t;
    ctx.fillStyle = pulse.color;
    ctx.shadowColor = pulse.color;
    ctx.shadowBlur = 10;
    ctx.globalAlpha = dark ? 0.78 : 0.62;
    ctx.beginPath();
    ctx.arc(px, py, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. Drifting glowing neural nodes
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const pulseRadius = n.r + Math.sin(n.phase) * 0.5;
    ctx.fillStyle = n.color;
    ctx.shadowColor = n.color;
    ctx.shadowBlur = 10;
    ctx.globalAlpha = dark ? 0.68 : 0.54;
    ctx.beginPath();
    ctx.arc(n.x, n.y, Math.max(1.5, pulseRadius), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function CyberNeuralConstellation({
  isDark,
  isActive,
}: CyberNeuralConstellationProps): JSX.Element | null {
  const webCanvasRef = useRef<WebCanvasElement | null>(null);
  const webNodesRef = useRef<NeuralNode[] | null>(null);
  const webPulsesRef = useRef<SynapsePulse[]>([]);
  const isDarkRef = useRef(isDark);
  isDarkRef.current = isDark;

  useEffect(() => {
    const canvas = webCanvasRef.current;
    if (!canvas || typeof requestAnimationFrame !== 'function') return;

    const win = globalThis as unknown as {
      devicePixelRatio?: number;
      innerWidth?: number;
      innerHeight?: number;
      matchMedia?: (query: string) => { matches: boolean };
      addEventListener?: (type: string, cb: () => void) => void;
      removeEventListener?: (type: string, cb: () => void) => void;
      ResizeObserver?: new (cb: () => void) => {
        observe(el: unknown): void;
        disconnect(): void;
      };
    };

    const reduceMotion = Boolean(
      typeof win.matchMedia === 'function' &&
        win.matchMedia('(prefers-reduced-motion: reduce)').matches,
    );

    let logicalW =
      canvas.clientWidth || canvas.parentElement?.clientWidth || win.innerWidth || 420;
    let logicalH =
      canvas.clientHeight || canvas.parentElement?.clientHeight || win.innerHeight || 840;

    const syncCanvasSize = () => {
      const dpr = Math.min(win.devicePixelRatio || 1, 2);
      const nextW =
        canvas.clientWidth || canvas.parentElement?.clientWidth || win.innerWidth || 420;
      const nextH =
        canvas.clientHeight || canvas.parentElement?.clientHeight || win.innerHeight || 840;
      logicalW = Math.max(nextW, 300);
      logicalH = Math.max(nextH, 480);
      canvas.width = Math.floor(logicalW * dpr);
      canvas.height = Math.floor(logicalH * dpr);
    };

    syncCanvasSize();

    if (!webNodesRef.current) {
      webNodesRef.current = createInitialNodes(logicalW, logicalH);
    }
    const nodes = webNodesRef.current;
    const pulses = webPulsesRef.current;

    const renderStatic = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const dpr = Math.min(win.devicePixelRatio || 1, 2);
      drawFrame(ctx, canvas, nodes, pulses, dpr, isDarkRef.current);
    };

    if (!isActive || reduceMotion) {
      renderStatic();
      return;
    }

    let resizeObserver: { observe(el: unknown): void; disconnect(): void } | null = null;
    if (typeof win.ResizeObserver === 'function' && canvas.parentElement) {
      resizeObserver = new win.ResizeObserver(() => {
        syncCanvasSize();
      });
      resizeObserver.observe(canvas.parentElement);
    } else if (typeof win.addEventListener === 'function') {
      win.addEventListener('resize', syncCanvasSize);
    }

    let rafId: number | null = null;
    let lastTimestamp: number | null = null;

    const renderFrame = (timestamp: number) => {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const dtScale =
          lastTimestamp !== null ? (timestamp - lastTimestamp) / 16.667 : 1;
        lastTimestamp = timestamp;
        const dpr = Math.min(win.devicePixelRatio || 1, 2);
        stepSimulation(nodes, pulses, logicalW, logicalH, dtScale);
        drawFrame(ctx, canvas, nodes, pulses, dpr, isDarkRef.current);
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
      if (resizeObserver) {
        resizeObserver.disconnect();
      } else if (typeof win.removeEventListener === 'function') {
        win.removeEventListener('resize', syncCanvasSize);
      }
    };
  }, [isActive]);

  return React.createElement('canvas', {
    ref: (el: WebCanvasElement | null) => {
      webCanvasRef.current = el;
    },
    style: {
      position: 'absolute',
      top: 0,
      left: 0,
      width: '100%',
      height: '100%',
      pointerEvents: 'none',
    },
  });
}
