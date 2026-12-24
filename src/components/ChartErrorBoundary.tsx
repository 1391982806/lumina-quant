import React from 'react';
import { AlertTriangle } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ChartErrorBoundary extends React.Component<
  { children: React.ReactNode; label?: string },
  State
> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || '图表引擎加载异常' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="flex h-[320px] flex-col items-center justify-center gap-2 rounded-2xl p-6 text-center text-xs"
          style={{
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid var(--glass-border)',
          }}
        >
          <AlertTriangle className="h-6 w-6 text-[#FFD60A]" />
          <div className="font-semibold">
            {this.props.label ? `${this.props.label} ` : ''}渲染受限
          </div>
          <p style={{ color: 'var(--text-secondary)' }}>
            {this.state.message}（部分移动端浏览器可能限制同时开启过多 WebGL 上下文）
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}
