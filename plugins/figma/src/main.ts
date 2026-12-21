import { snapshot } from "./snapshot";

figma.showUI(__html__, { width: 360, height: 340, themeColors: true });

figma.ui.onmessage = async (message: unknown) => {
  if (message !== "read") return;
  try {
    const [collections, variables] = await Promise.all([
      figma.variables.getLocalVariableCollectionsAsync(),
      figma.variables.getLocalVariablesAsync(),
    ]);
    figma.ui.postMessage({
      type: "snapshot",
      count: variables.length,
      json: JSON.stringify(snapshot(collections, variables), null, 2),
    });
  } catch {
    figma.ui.postMessage({
      type: "error",
      message: "Could not read local variables. Refresh to retry.",
    });
  }
};
