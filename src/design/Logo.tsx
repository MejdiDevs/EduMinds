/**
 * The EduMinds logo, straight from the brand sheet (public/brand/*.svg, cut from EduMinds-logo-sheet.pdf).
 * `tone` is the surface it sits on: "light" uses the full-colour artwork, "dark" the one made for navy.
 */
export type LogoVariant = 'horizontal' | 'stacked' | 'icon' | 'wordmark';

export function BrandLogo({ variant = 'horizontal', tone = 'light', height = 32, className = '' }: { variant?: LogoVariant; tone?: 'light' | 'dark'; height?: number; className?: string }) {
  return <img className={`brand-logo ${className}`} src={`/brand/logo-${variant}-${tone === 'dark' ? 'navy' : 'color'}.svg`} alt="EduMinds" draggable={false} style={{ height, width: 'auto' }} />;
}

/** the app icon (rounded navy square), for places that show "the app" */
export function AppIcon({ size = 44, className = '' }: { size?: number; className?: string }) {
  return <img className={`brand-appicon ${className}`} src="/brand/logo-app-icon.svg" alt="" aria-hidden="true" draggable={false} width={size} height={size} style={{ width: size, height: size }} />;
}

/** kept for older call sites: the horizontal logo */
export const Lockup = ({ size = 34, tone = 'light' }: { size?: number; tone?: 'light' | 'dark' }) => <BrandLogo variant="horizontal" tone={tone} height={size} />;
