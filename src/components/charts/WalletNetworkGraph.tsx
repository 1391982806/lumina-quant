import { useEffect, useRef, useState } from 'react';
import ForceGraph3D from '3d-force-graph';
import type { WalletLink, WalletNode } from '../../types/market';
import { formatCompactUsd } from '../../utils/format';

interface Props {
  nodes: WalletNode[];
  links: WalletLink[];
  theme: 'dark' | 'light';
}

const GROUP_COLORS: Record<WalletNode['group'], string> = {
  whale: '#FFD60A',
  exchange: '#5AC8FA',
  etf: '#30D158',
  institution: '#BF5AF2',
  market_maker: '#FF9F0A',
};

const GROUP_LABELS: Record<WalletNode['group'], string> = {
  whale: '巨鲸/主权席位',
  exchange: '交易所/暗池',
  etf: 'ETF 资金池',
  institution: '头部机构',
  market_maker: '做市商 MM',
};

export function WalletNetworkGraph({ nodes, links, theme }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [selectedNode, setSelectedNode] = useState<WalletNode | null>(
    nodes[0] ?? null
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el || nodes.length === 0) return;

    // Clone to avoid mutating React props (d3-force mutates links/nodes in place)
    const graphData = {
      nodes: nodes.map((n) => ({ ...n })),
      links: links.map((l) => ({ ...l })),
    };

    const width = Math.max(320, el.clientWidth);
    const height = 360;

    const Graph = ForceGraph3D()(el)
      .width(width)
      .height(height)
      .backgroundColor(theme === 'dark' ? 'rgba(6, 13, 28, 0.01)' : 'rgba(235, 242, 255, 0.01)')
      .graphData(graphData)
      .nodeLabel(
        (n: WalletNode) =>
          `${n.label} | 余额 ${formatCompactUsd(n.balanceUsd)} | 24h净流 ${formatCompactUsd(n.netFlow24h)}`
      )
      .nodeColor((n: WalletNode) => GROUP_COLORS[n.group] ?? '#5AC8FA')
      .nodeVal((n: WalletNode) => Math.max(4, Math.log10(Math.max(1e6, n.balanceUsd)) * 2.5))
      .nodeOpacity(0.92)
      .linkColor((l: WalletLink) =>
        l.type === 'inflow'
          ? 'rgba(48, 209, 88, 0.65)'
          : l.type === 'outflow'
            ? 'rgba(255, 69, 58, 0.65)'
            : 'rgba(90, 200, 250, 0.55)'
      )
      .linkWidth(1.6)
      .linkDirectionalParticles(3)
      .linkDirectionalParticleSpeed(0.0075)
      .linkDirectionalParticleWidth(2.4)
      .onNodeClick((n: WalletNode) => setSelectedNode(n));

    Graph.cameraPosition({ x: 0, y: 0, z: 220 });

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        Graph.width(Math.max(300, Math.floor(entry.contentRect.width)));
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      try {
        Graph._destructor?.();
      } catch {
        // ignore
      }
      el.innerHTML = '';
    };
  }, [nodes, links, theme]);

  return (
    <div className="w-full space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-3">
          {(Object.keys(GROUP_LABELS) as WalletNode['group'][]).map((grp) => (
            <span key={grp} className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: GROUP_COLORS[grp] }}
              />
              <span style={{ color: 'var(--text-secondary)' }}>
                {GROUP_LABELS[grp]}
              </span>
            </span>
          ))}
        </div>
        <span style={{ color: 'var(--text-tertiary)' }}>
          Engine · 3d-force-graph WebGL
        </span>
      </div>

      <div className="relative rounded-2xl overflow-hidden border border-white/10">
        <div ref={containerRef} className="w-full h-[360px]" />

        {selectedNode && (
          <div className="liquid-glass-strong absolute bottom-3 left-3 right-3 sm:right-auto sm:min-w-[280px] rounded-2xl px-3.5 py-2.5 text-xs">
            <div className="flex items-center justify-between gap-3">
              <span className="font-semibold flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: GROUP_COLORS[selectedNode.group] }}
                />
                {selectedNode.label}
              </span>
              <span
                className="rounded-full px-2 py-0.5 text-[10px]"
                style={{
                  background: 'rgba(255,255,255,0.08)',
                  color: 'var(--text-secondary)',
                }}
              >
                {GROUP_LABELS[selectedNode.group]}
              </span>
            </div>
            <div className="mt-1.5 flex items-center gap-4 tabular-nums text-[11px]">
              <span style={{ color: 'var(--text-secondary)' }}>
                托管规模: <strong>{formatCompactUsd(selectedNode.balanceUsd)}</strong>
              </span>
              <span
                style={{
                  color:
                    selectedNode.netFlow24h >= 0
                      ? 'var(--signal-bull)'
                      : 'var(--signal-bear)',
                }}
              >
                24h 净流: <strong>{formatCompactUsd(selectedNode.netFlow24h)}</strong>
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
