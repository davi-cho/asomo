import type { DesktopBackend } from "../backend.js";

// Without workspace information, a window without focus may be covered or on another workspace.
export const genericBackend: DesktopBackend = {
  name: "generic",
  async isElsewhere(window) {
    return !(await window.hasFocus());
  },
};
