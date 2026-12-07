import type { ReactNode } from "react";

export interface EditorialShellProps {
  children: ReactNode;
  initials?: string;
  pathname: string;
}

export interface PracticeNavigationProps {
  pathname: string;
  workspace?: { base: string; mode: string };
  onNavigate?: () => void;
}
export type PracticeMobileMenuProps = Omit<PracticeNavigationProps, "onNavigate">;
export interface EchoWordmarkProps {
  onNavigate?: () => void;
}
