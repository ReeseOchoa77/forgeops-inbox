import type { CSSProperties, ReactNode } from 'react'

/**
 * Temporary Light-mode island for surfaces that must ignore global Dark theme
 * (opened email viewer). Sets `data-theme="light"` so `--fo-*` tokens resolve
 * to the Light palette for descendants without changing `<html data-theme>`.
 *
 * Reversible: remove the wrapper when a designed Dark email reader is ready.
 */
export function ForcedLightScope({
  children,
  style,
  className,
  testId = 'forced-light-scope',
}: {
  children: ReactNode
  style?: CSSProperties
  className?: string
  testId?: string
}) {
  return (
    <div
      data-theme="light"
      data-fo-theme-scope="light"
      data-testid={testId}
      className={className}
      style={{
        colorScheme: 'light',
        color: 'var(--fo-text-primary)',
        background: 'var(--fo-bg-app)',
        ...style,
      }}
    >
      {children}
    </div>
  )
}
