import { useState, type ReactNode } from 'react';
import {
  FloatingPortal,
  autoUpdate,
  flip,
  offset,
  shift,
  useClick,
  useDismiss,
  useFloating,
  useHover,
  useInteractions,
  useRole,
  type Placement,
} from '@floating-ui/react';
import { HelpCircle } from 'lucide-react';

interface LiquidPopoverProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  placement?: Placement;
  trigger: ReactNode;
  children: ReactNode;
  className?: string;
}

export function LiquidPopover({
  open,
  onOpenChange,
  placement = 'bottom-end',
  trigger,
  children,
  className = '',
}: LiquidPopoverProps) {
  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange,
    placement,
    whileElementsMounted: autoUpdate,
    middleware: [offset(10), flip({ padding: 12 }), shift({ padding: 12 })],
  });

  const click = useClick(context);
  const dismiss = useDismiss(context);
  const role = useRole(context, { role: 'dialog' });
  const { getReferenceProps, getFloatingProps } = useInteractions([
    click,
    dismiss,
    role,
  ]);

  return (
    <>
      <div
        ref={refs.setReference}
        {...getReferenceProps({
          onClick: (e) => e.stopPropagation(),
        })}
        className="inline-flex"
      >
        {trigger}
      </div>

      {open && (
        <FloatingPortal>
          <div
            ref={refs.setFloating}
            style={{ ...floatingStyles, zIndex: 90 }}
            {...getFloatingProps({
              onClick: (e) => e.stopPropagation(),
            })}
            className={`liquid-glass-strong liquid-rim-glint rounded-[22px] shadow-2xl ${className}`}
          >
            {children}
          </div>
        </FloatingPortal>
      )}
    </>
  );
}

interface QuantTermTooltipProps {
  label: string;
  explanation: string;
  placement?: Placement;
}

export function QuantTermTooltip({
  label,
  explanation,
  placement = 'top',
}: QuantTermTooltipProps) {
  const [open, setOpen] = useState(false);
  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: setOpen,
    placement,
    whileElementsMounted: autoUpdate,
    middleware: [offset(8), flip({ padding: 12 }), shift({ padding: 12 })],
  });

  const hover = useHover(context, { move: false, delay: { open: 120, close: 100 } });
  const click = useClick(context);
  const dismiss = useDismiss(context);
  const role = useRole(context, { role: 'tooltip' });
  const { getReferenceProps, getFloatingProps } = useInteractions([
    hover,
    click,
    dismiss,
    role,
  ]);

  return (
    <>
      <button
        type="button"
        ref={refs.setReference}
        {...getReferenceProps({
          onClick: (e) => e.stopPropagation(),
        })}
        className="inline-flex items-center gap-1 text-[10px] cursor-pointer hover:opacity-100 transition-opacity"
        style={{ color: 'var(--text-tertiary)' }}
      >
        <span>{label}</span>
        <HelpCircle className="h-3 w-3 opacity-70" />
      </button>

      {open && (
        <FloatingPortal>
          <div
            ref={refs.setFloating}
            style={{
              ...floatingStyles,
              zIndex: 95,
              color: 'var(--text-primary)',
            }}
            {...getFloatingProps({
              onClick: (e) => e.stopPropagation(),
            })}
            className="liquid-glass-strong max-w-[230px] rounded-2xl px-3 py-2 text-[11px] leading-relaxed shadow-2xl"
          >
            <div className="font-semibold text-[#F2D492] mb-0.5">{label}</div>
            <div style={{ color: 'var(--text-secondary)' }}>{explanation}</div>
          </div>
        </FloatingPortal>
      )}
    </>
  );
}
