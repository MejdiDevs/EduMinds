import { createContext, useContext, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from './icons';

type Variant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger';
export function Button({ variant = 'primary', size, block, icon, children, className = '', ...rest }: { variant?: Variant; size?: 'sm' | 'lg'; block?: boolean; icon?: IconName; children?: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button className={`btn btn--${variant}${size ? ` btn--${size}` : ''}${block ? ' btn--block' : ''} ${className}`} {...rest}>
      {icon && <Icon name={icon} size={size === 'sm' ? 16 : 20} />}
      {children}
    </button>
  );
}

export function IconButton({ icon, label, small, on, className = '', ...rest }: { icon: IconName; label: string; small?: boolean; on?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button className={`icon-btn${small ? ' icon-btn--sm' : ''}${on ? ' is-on' : ''} ${className}`} aria-label={label} title={label} {...rest}>
      <Icon name={icon} size={small ? 18 : 22} />
    </button>
  );
}

export function Chip({ tone, icon, children, title }: { tone?: 'primary' | 'accent' | 'danger' | 'warm'; icon?: IconName; children: ReactNode; title?: string }) {
  return <span className={`chip${tone ? ` chip--${tone}` : ''}`} title={title}>{icon && <Icon name={icon} size={14} />}{children}</span>;
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  const i = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div className="seg" role="group" aria-label={label} style={{ ['--n' as string]: options.length, ['--i' as string]: i }}>
      {options.map((o) => <button key={o.value} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <label className="switch"><input type="checkbox" role="switch" aria-label={label} checked={checked} onChange={(e) => onChange(e.target.checked)} /><span /></label>;
}

export function EmptyState({ icon, title, children, action }: { icon: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="empty"><div className="ico"><Icon name={icon} size={26} /></div><h3>{title}</h3>{children && <p style={{ maxWidth: 360 }}>{children}</p>}{action}</div>;
}

export function Progress({ value }: { value: number }) {
  return <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}><i style={{ width: `${Math.round(value * 100)}%` }} /></div>;
}

/** iOS-style header: a large title that collapses into a compact bar once it scrolls away. */
export function ScreenHeader({ title, subtitle, back, trailing }: { title: string; subtitle?: ReactNode; back?: { label: string; onClick(): void }; trailing?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const top = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 44;
    const io = new IntersectionObserver(([e]) => setCompact(!e.isIntersecting), { root: el.closest('.scroll'), rootMargin: `-${top + 8}px 0px 0px 0px` });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <>
      <div className={`navbar${compact ? ' is-compact' : ''}`}>
        <div className="navbar__lead">{back && <button className="navback" onClick={back.onClick}><Icon name="back" size={24} />{back.label}</button>}</div>
        <div className="navbar__title" aria-hidden="true">{title}</div>
        <div className="navbar__trail">{trailing}</div>
      </div>
      <div className="large-title" ref={ref}><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>
    </>
  );
}

/** One row of a grouped list. Renders a button when it acts, a div when it only informs. */
export function Item({ icon, tone, title, sub, end, chevron, onClick, href, danger, disabled, className = '' }: { icon?: ReactNode; tone?: 'sky' | 'navy' | 'amber'; title: ReactNode; sub?: ReactNode; end?: ReactNode; chevron?: boolean; onClick?(): void; href?: string; danger?: boolean; disabled?: boolean; className?: string }) {
  const body = (
    <>
      {icon && <span className={`item__ico${tone ? ` item__ico--${tone}` : ''}`}>{icon}</span>}
      <span className="item__body"><span className="item__title">{title}</span>{sub && <span className="item__sub">{sub}</span>}</span>
      {(end || chevron) && <span className="item__end">{end}{chevron && <Icon name="next" size={18} />}</span>}
    </>
  );
  const cls = `item${danger ? ' item--danger' : ''}${onClick || href ? '' : ' item--static'} ${className}`;
  if (href) return <a className={cls} href={href}>{body}</a>;
  if (onClick) return <button className={cls} onClick={onClick} disabled={disabled}>{body}</button>;
  return <div className={cls}>{body}</div>;
}

/** The primary buttons of a screen, fixed above the tab bar (it renders into the frame's action slot). */
export const ActionSlot = createContext<HTMLElement | null>(null);
export function ActionBar({ children }: { children: ReactNode }) {
  const slot = useContext(ActionSlot);
  return slot ? createPortal(<div className="actionbar">{children}</div>, slot) : null;
}
