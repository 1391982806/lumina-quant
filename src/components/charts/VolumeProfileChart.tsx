import { useEffect, useRef, useState } from 'react';
import * as d3 from 'd3';
import type { VolumeProfileBucket } from '../../types/market';
import { formatPrice } from '../../utils/format';

interface Props {
  buckets: VolumeProfileBucket[];
  poc: number;
  vah: number;
  val: number;
  currentPrice: number;
  theme: 'dark' | 'light';
}

export function VolumeProfileChart({
  buckets,
  poc,
  vah,
  val,
  currentPrice,
  theme,
}: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<VolumeProfileBucket | null>(null);

  useEffect(() => {
    const svgEl = svgRef.current;
    const wrapEl = wrapRef.current;
    if (!svgEl || !wrapEl || buckets.length === 0) return;

    const render = () => {
      const width = Math.max(320, wrapEl.clientWidth);
      const height = 340;
      const margin = { top: 18, right: 24, bottom: 24, left: 76 };
      const innerW = width - margin.left - margin.right;
      const innerH = height - margin.top - margin.bottom;

      const isDark = theme === 'dark';
      const svg = d3.select(svgEl);
      svg.selectAll('*').remove();
      svg.attr('width', width).attr('height', height);

      const g = svg
        .append('g')
        .attr('transform', `translate(${margin.left},${margin.top})`);

      const ordered = [...buckets].sort((a, b) => b.price - a.price);
      const maxVol = d3.max(ordered, (d) => d.totalVolume) ?? 1;

      const yScale = d3
        .scaleBand<number>()
        .domain(ordered.map((d) => d.price))
        .range([0, innerH])
        .padding(0.18);

      const xScale = d3.scaleLinear().domain([0, maxVol]).range([0, innerW]);

      // Value Area Highlight Band
      const vaBuckets = ordered.filter((d) => d.inValueArea);
      if (vaBuckets.length > 0) {
        const topY = yScale(vaBuckets[0].price) ?? 0;
        const botY =
          (yScale(vaBuckets[vaBuckets.length - 1].price) ?? innerH) +
          yScale.bandwidth();
        g.append('rect')
          .attr('x', 0)
          .attr('y', topY)
          .attr('width', innerW)
          .attr('height', Math.max(4, botY - topY))
          .attr('rx', 8)
          .attr(
            'fill',
            isDark ? 'rgba(90, 200, 250, 0.08)' : 'rgba(0, 122, 255, 0.08)'
          );
      }

      // Buy volume bar
      g.selectAll('.bar-buy')
        .data(ordered)
        .join('rect')
        .attr('class', 'bar-buy')
        .attr('x', 0)
        .attr('y', (d) => yScale(d.price) ?? 0)
        .attr('height', yScale.bandwidth())
        .attr('rx', 4)
        .attr('fill', (d) =>
          d.isPOC ? '#FFD60A' : 'rgba(48, 209, 88, 0.78)'
        )
        .attr('width', 0)
        .transition()
        .duration(600)
        .ease(d3.easeCubicOut)
        .attr('width', (d) => xScale(d.buyVolume));

      // Sell volume stacked bar
      g.selectAll('.bar-sell')
        .data(ordered)
        .join('rect')
        .attr('class', 'bar-sell')
        .attr('x', (d) => xScale(d.buyVolume))
        .attr('y', (d) => yScale(d.price) ?? 0)
        .attr('height', yScale.bandwidth())
        .attr('rx', 4)
        .attr('fill', (d) =>
          d.isPOC ? 'rgba(255, 214, 10, 0.65)' : 'rgba(255, 69, 58, 0.74)'
        )
        .attr('width', 0)
        .transition()
        .duration(650)
        .ease(d3.easeCubicOut)
        .attr('width', (d) => xScale(d.sellVolume));

      // Invisible hit targets for hover interaction
      g.selectAll('.hit-row')
        .data(ordered)
        .join('rect')
        .attr('x', 0)
        .attr('y', (d) => yScale(d.price) ?? 0)
        .attr('width', innerW)
        .attr('height', yScale.bandwidth())
        .attr('fill', 'transparent')
        .style('cursor', 'crosshair')
        .on('mouseenter', (_ev, d) => setHovered(d))
        .on('mouseleave', () => setHovered(null));

      // POC dashed guide line
      const pocBucket = ordered.find((d) => d.isPOC);
      if (pocBucket) {
        const py = (yScale(pocBucket.price) ?? 0) + yScale.bandwidth() / 2;
        g.append('line')
          .attr('x1', 0)
          .attr('x2', innerW)
          .attr('y1', py)
          .attr('y2', py)
          .attr('stroke', '#FFD60A')
          .attr('stroke-width', 1.4)
          .attr('stroke-dasharray', '4 3');

        g.append('text')
          .attr('x', innerW - 4)
          .attr('y', py - 5)
          .attr('text-anchor', 'end')
          .attr('fill', '#FFD60A')
          .attr('font-size', 11)
          .attr('font-weight', 600)
          .text(`POC ${formatPrice(poc)}`);
      }

      // Current price reference line
      const nearestCurrent = ordered.reduce((prev, cur) =>
        Math.abs(cur.price - currentPrice) < Math.abs(prev.price - currentPrice)
          ? cur
          : prev
      );
      const cy = (yScale(nearestCurrent.price) ?? 0) + yScale.bandwidth() / 2;
      g.append('line')
        .attr('x1', 0)
        .attr('x2', innerW)
        .attr('y1', cy)
        .attr('y2', cy)
        .attr('stroke', '#5AC8FA')
        .attr('stroke-width', 1.6);

      // Y-Axis Price Labels (every 3rd bucket)
      const tickPrices = ordered
        .filter((_, idx) => idx % 3 === 0 || idx === ordered.length - 1)
        .map((d) => d.price);

      const yAxis = d3
        .axisLeft(yScale)
        .tickValues(tickPrices)
        .tickFormat((d) => formatPrice(Number(d)));

      g.append('g')
        .call(yAxis)
        .call((axis) => axis.select('.domain').remove())
        .call((axis) => axis.selectAll('.tick line').remove())
        .selectAll('text')
        .attr('fill', isDark ? 'rgba(210,226,252,0.72)' : 'rgba(24,42,72,0.72)')
        .attr('font-size', 10.5);
    };

    render();
    const ro = new ResizeObserver(render);
    ro.observe(wrapEl);
    return () => ro.disconnect();
  }, [buckets, poc, vah, val, currentPrice, theme]);

  return (
    <div className="w-full">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-3 tabular-nums">
          <span>
            POC 控制点:{' '}
            <strong className="text-[#FFD60A]">{formatPrice(poc)}</strong>
          </span>
          <span style={{ color: 'var(--text-secondary)' }}>
            70% 价值区: {formatPrice(val)} – {formatPrice(vah)}
          </span>
          {hovered && (
            <span className="rounded-full px-2 py-0.5 bg-white/10">
              价位 {formatPrice(hovered.price)} · 买{' '}
              <span className="text-[#30D158]">{Math.round(hovered.buyVolume).toLocaleString()}</span>{' '}
              / 卖{' '}
              <span className="text-[#FF453A]">{Math.round(hovered.sellVolume).toLocaleString()}</span>
            </span>
          )}
        </div>
        <span style={{ color: 'var(--text-tertiary)' }}>
          Engine · D3.js VPVR
        </span>
      </div>
      <div ref={wrapRef} className="w-full overflow-hidden">
        <svg ref={svgRef} className="w-full block" />
      </div>
    </div>
  );
}
