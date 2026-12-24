declare module 'plotly.js-gl3d-dist-min' {
  const Plotly: {
    newPlot: (
      root: HTMLElement,
      data: Record<string, unknown>[],
      layout?: Record<string, unknown>,
      config?: Record<string, unknown>
    ) => Promise<void>;
    react: (
      root: HTMLElement,
      data: Record<string, unknown>[],
      layout?: Record<string, unknown>,
      config?: Record<string, unknown>
    ) => Promise<void>;
    purge: (root: HTMLElement) => void;
    Plots: {
      resize: (root: HTMLElement) => void;
    };
  };
  export default Plotly;
}

declare module '3d-force-graph' {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ForceGraph3D: any;
  export default ForceGraph3D;
}
