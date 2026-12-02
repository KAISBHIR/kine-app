import type { StaffMeDto } from '../api/types';

/**
 * Dashboard state shared by every page: who is signed in, and how to move
 * between pages. Pages import this module — never the entry file — so the
 * module graph has no cycle and there is exactly one copy of this state.
 * The entry file (main.ts) registers the shell actions at start-up.
 */

let me: StaffMeDto | null = null;

interface ShellActions {
  route(): Promise<void>;
  signedIn(dto: StaffMeDto): Promise<void>;
  refreshShell(dto: StaffMeDto): void;
}
let shell: ShellActions | null = null;

export function registerShell(actions: ShellActions): void {
  shell = actions;
}

/** The signed-in staff member. Only pages shown after sign-in call this. */
export function staff(): StaffMeDto {
  if (!me) throw new Error('No staff member signed in');
  return me;
}

export function currentStaff(): StaffMeDto | null {
  return me;
}

export function setStaff(dto: StaffMeDto | null): void {
  me = dto;
}

export function go(hash: string): void {
  if (location.hash === hash) void shell?.route();
  else location.hash = hash;
}

export function signedIn(dto: StaffMeDto): Promise<void> {
  return shell ? shell.signedIn(dto) : Promise.resolve();
}

export function refreshShell(dto: StaffMeDto): void {
  shell?.refreshShell(dto);
}

/** The review badge in the navigation; pages refresh it after a review. */
export function setReviewBadge(n: number): void {
  for (const el of document.querySelectorAll<HTMLElement>('[data-badge]')) {
    el.textContent = String(n);
    el.hidden = n === 0;
  }
}
