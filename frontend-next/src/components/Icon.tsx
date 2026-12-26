import type { ReactNode, SVGProps } from 'react';

export type IconName =
  | 'copy'
  | 'undo'
  | 'search'
  | 'x'
  | 'menu'
  | 'chevronDown'
  | 'arrowLeft'
  | 'arrowRight'
  | 'arrowUpRight'
  | 'bookmark'
  | 'logOut'
  | 'rotateCcw'
  | 'listFilter'
  | 'check'
  | 'plus'
  | 'minus';

const paths: Record<IconName, ReactNode> = {
  copy: <><rect width="14" height="14" x="8" y="8" rx="2" /><path d="M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2" /></>,
  undo: <><path d="m9 14-4-4 4-4" /><path d="M5 10h11a5 5 0 0 1 0 10h-1" /></>,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.7-3.7" />
    </>
  ),
  x: <path d="M18 6 6 18M6 6l12 12" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  chevronDown: <path d="m6 9 6 6 6-6" />,
  arrowLeft: (
    <>
      <path d="m12 19-7-7 7-7" />
      <path d="M19 12H5" />
    </>
  ),
  arrowRight: (
    <>
      <path d="m12 5 7 7-7 7" />
      <path d="M5 12h14" />
    </>
  ),
  arrowUpRight: (
    <>
      <path d="M7 17 17 7" />
      <path d="M8 7h9v9" />
    </>
  ),
  bookmark: <path d="M6 4h12v17l-6-4-6 4z" />,
  logOut: (
    <>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="m16 17 5-5-5-5" />
      <path d="M21 12H9" />
    </>
  ),
  rotateCcw: (
    <>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
    </>
  ),
  listFilter: <path d="M4 6h16M7 12h10M10 18h4" />,
  check: <path d="m20 6-11 11-5-5" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
};

export function Icon({
  name,
  size = 18,
  strokeWidth = 1.6,
  className,
  ...props
}: { name: IconName; size?: number; strokeWidth?: number } & Omit<SVGProps<SVGSVGElement>, 'name'>) {
  return (
    <svg
      className={`icon${className ? ` ${className}` : ''}`}
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      {paths[name]}
    </svg>
  );
}
