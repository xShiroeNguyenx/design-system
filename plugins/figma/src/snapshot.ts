// Figma exposes properties through getters. Copy only the fields read by
// src/engine/importers/figma.ts, never the plugin API objects themselves.
export function snapshot(collections: VariableCollection[], variables: Variable[]) {
  const variableCollections = collections.map(({ id, name, defaultModeId, modes }) => ({
    id, name, defaultModeId,
    modes: modes.map(({ modeId, name }) => ({ modeId, name })),
  }));
  const entries = variables.map(({
    id, name, variableCollectionId, resolvedType, valuesByMode, scopes, description,
  }) => ({
    id, name, variableCollectionId, resolvedType, valuesByMode, scopes, description,
  }));

  return { meta: { variableCollections: byId(variableCollections), variables: byId(entries) } };
}

function byId<T extends { id: string }>(items: T[]): Record<string, T> {
  const map: Record<string, T> = {};
  for (const item of items) map[item.id] = item;
  return map;
}
