import { useEffect, useRef } from 'react';
import Plotly from 'plotly.js-gl3d-dist-min';
import type { VolSurfaceData } from '../../types/market';

interface Props {
  volSurface: VolSurfaceData;
  symbol: string;
  theme: 'dark' | 'light';
}

export function VolatilitySurfaceChart({ volSurface, symbol, theme }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || volSurface.zMatrix.length === 0) return;

    const isDark = theme === 'dark';
    const textColor = isDark ? 'rgba(220,234,255,0.78)' : 'rgba(18,34,64,0.8)';
    const gridColor = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(18,40,84,0.14)';

    const data = [
      {
        type: 'surface',
        x: volSurface.strikes,
        y: volSurface.expiries,
        z: volSurface.zMatrix,
        colorscale: [
          [0, '#0ea5e9'],
          [0.35, '#38bdf8'],
          [0.65, '#a855f7'],
          [0.85, '#ec4899'],
          [1, '#facc15'],
        ],
        showscale: true,
        colorbar: {
          thickness: 10,
          len: 0.65,
          tickfont: { color: textColor, size: 10 },
          title: { text: 'IV%', font: { color: textColor, size: 11 } },
        },
        contours: {
          z: {
            show: true,
            usecolormap: true,
            highlightcolor: '#ffffff',
            project: { z: true },
          },
        },
        hovertemplate:
          '行权偏离 %{x}%<br>到期 %{y}<br>隐含波动率 %{z:.1f}%<extra></extra>',
      },
    ];

    const layout = {
      autosize: true,
      height: 360,
      margin: { l: 0, r: 0, t: 8, b: 0 },
      paper_bgcolor: 'rgba(0,0,0,0)',
      plot_bgcolor: 'rgba(0,0,0,0)',
      scene: {
        bgcolor: 'rgba(0,0,0,0)',
        xaxis: {
          title: { text: 'Moneyness (%)', font: { color: textColor, size: 11 } },
          tickfont: { color: textColor, size: 10 },
          gridcolor: gridColor,
          zerolinecolor: gridColor,
        },
        yaxis: {
          title: { text: 'Expiry', font: { color: textColor, size: 11 } },
          tickfont: { color: textColor, size: 10 },
          gridcolor: gridColor,
        },
        zaxis: {
          title: { text: 'IV (%)', font: { color: textColor, size: 11 } },
          tickfont: { color: textColor, size: 10 },
          gridcolor: gridColor,
        },
        camera: {
          eye: { x: 1.55, y: -1.55, z: 0.95 },
        },
      },
    };

    void Plotly.newPlot(el, data, layout, {
      responsive: true,
      displaylogo: false,
      modeBarButtonsToRemove: ['toImage', 'sendDataToCloud'],
    });

    const ro = new ResizeObserver(() => {
      try {
        Plotly.Plots.resize(el);
      } catch {
        // ignore resize race
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      try {
        Plotly.purge(el);
      } catch {
        // ignore cleanup race
      }
    };
  }, [volSurface, symbol, theme]);

  return (
    <div className="w-full">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-3 tabular-nums">
          <span>
            30D ATM 隐含波动率:{' '}
            <strong className="text-[#5AC8FA]">{volSurface.atmIV.toFixed(1)}%</strong>
          </span>
          <span style={{ color: 'var(--text-secondary)' }}>
            25D Skew 偏度:{' '}
            <strong
              style={{
                color: volSurface.skew25d > 0 ? '#FF9F0A' : 'var(--signal-bull)',
              }}
            >
              {volSurface.skew25d > 0 ? '+' : ''}
              {volSurface.skew25d.toFixed(2)}%
            </strong>
          </span>
          <span style={{ color: 'var(--text-tertiary)' }}>支持鼠标拖拽旋转 3D 曲面</span>
        </div>
        <span style={{ color: 'var(--text-tertiary)' }}>
          Engine · Plotly 3D Surface
        </span>
      </div>
      <div ref={containerRef} className="w-full h-[360px] rounded-2xl overflow-hidden" />
    </div>
  );
}
