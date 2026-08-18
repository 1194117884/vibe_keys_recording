export type AnimationMode = "system" | "on" | "off";

export function parseAnimationMode(value: string | null): AnimationMode {
  return value === "on" || value === "off" ? value : "system";
}

export function animationsEnabled(mode: AnimationMode, systemPrefersReducedMotion: boolean): boolean {
  if (mode === "off") return false;
  if (mode === "on") return true;
  return !systemPrefersReducedMotion;
}
