export const NAV_COLLAPSED_KEY = "denotes.topics.navCollapsed";

export function readNavCollapsed(): boolean {
  try {
    return window.localStorage.getItem(NAV_COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeNavCollapsed(value: boolean): void {
  try {
    window.localStorage.setItem(NAV_COLLAPSED_KEY, value ? "1" : "0");
  } catch {
    // storage unavailable; the preference just is not remembered
  }
}
