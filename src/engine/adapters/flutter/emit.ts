/**
 * Flutter adapter (PLAN §8, stack flutter). A different engine: no CSS vars / no
 * data-theme. Emits an N-mode `Map<String, ThemeData>` (ThemeMode only covers
 * light/dark/system, so it can't express >2 modes) + a ChangeNotifier controller.
 *
 * The generated theme file carries `// dsmcp:generated` so its `Color(0x..)`
 * literals are accepted by the no-raw-color-dart rule (definition site).
 *
 * NOTE: generated Dart is structurally emitted but NOT compile-verified here
 * (no Dart toolchain in this environment).
 */

import { ModeName, ThemeDefinition } from "../../tokens/types.js";
import { createContext, resolveToken } from "../../tokens/resolver.js";
import { modeBrightness } from "../../tokens/brightness.js";
import { getComponentSpec, listComponentNames } from "../../components/specs.js";

/** CSS hex (#rgb/#rrggbb/#rrggbbaa) -> Dart `Color(0xAARRGGBB)`. */
export function hexToDartColor(input: string): string {
  const s = input.trim().replace(/^#/, "");
  let rrggbb: string;
  let aa = "FF";
  if (s.length === 3) {
    rrggbb = s.split("").map((c) => c + c).join("");
  } else if (s.length === 6) {
    rrggbb = s;
  } else if (s.length === 8) {
    rrggbb = s.slice(0, 6);
    aa = s.slice(6, 8); // CSS #RRGGBBAA -> Dart alpha moves to front
  } else {
    throw new Error(`Cannot convert '${input}' to a Dart Color`);
  }
  return `Color(0x${(aa + rrggbb).toUpperCase()})`;
}

/** Dart-safe identifier from a mode name (high-contrast-dark -> high_contrast_dark). */
function ident(mode: ModeName): string {
  return mode.replace(/[^a-zA-Z0-9]/g, "_");
}

const ROLES: Array<[dartParam: string, tokenPath: string]> = [
  ["primary", "color.action.primary.bg"],
  ["onPrimary", "color.action.primary.fg"],
  ["secondary", "color.action.secondary.bg"],
  ["onSecondary", "color.action.secondary.fg"],
  ["error", "color.action.danger.bg"],
  ["onError", "color.action.danger.fg"],
  ["surface", "color.bg.raised"],
  ["onSurface", "color.text.primary"],
  ["outline", "color.border.default"],
];

/** Emit the generated ThemeData map (lib/theme/app_theme.dart). */
export function emitFlutterTheme(theme: ThemeDefinition, modes: ModeName[], defaultMode: ModeName): string {
  const ctx = createContext(theme);
  const schemes = modes
    .map((mode) => {
      const brightness = modeBrightness(theme, mode, ctx) === "dark" ? "Brightness.dark" : "Brightness.light";
      const lines = ROLES.map(([param, path]) => {
        const hex = String(resolveToken(path, mode, ctx));
        return `      ${param}: ${hexToDartColor(hex)},`;
      }).join("\n");
      return `ColorScheme _scheme_${ident(mode)}() => const ColorScheme(\n      brightness: ${brightness},\n${lines}\n    );`;
    })
    .join("\n\n");

  // Status colors are not Material ColorScheme roles, so they ride on a
  // ThemeExtension — emitted only when the theme defines every status token.
  const statusByMode = new Map<ModeName, string[]>();
  for (const mode of modes) {
    try {
      statusByMode.set(
        mode,
        STATUS_ROLES.map(([param, path]) => `${param}: ${hexToDartColor(String(resolveToken(path, mode, ctx)))}`)
      );
    } catch {
      statusByMode.clear();
      break;
    }
  }
  const hasStatus = statusByMode.size === modes.length;

  const statusConsts = hasStatus
    ? modes
        .map((mode) => `const StatusColors _status_${ident(mode)} = StatusColors(\n  ${statusByMode.get(mode)!.join(",\n  ")},\n);`)
        .join("\n\n")
    : "";

  const entries = modes
    .map((mode) => {
      const ext = hasStatus ? `, extensions: const <ThemeExtension<dynamic>>[_status_${ident(mode)}]` : "";
      return `  '${mode}': ThemeData(useMaterial3: true, colorScheme: _scheme_${ident(mode)}()${ext}),`;
    })
    .join("\n");

  return `// dsmcp:generated — Color() literals are allowed in this theme source. DO NOT EDIT BY HAND.
import 'package:flutter/material.dart';

const List<String> appModes = ${JSON.stringify(modes)};
const String defaultMode = '${defaultMode}';

${schemes}
${hasStatus ? `\n${STATUS_COLORS_CLASS}\n${statusConsts}\n` : ""}
final Map<String, ThemeData> appThemes = {
${entries}
};
`;
}

const STATUS_ROLES: Array<[dartParam: string, tokenPath: string]> = [
  ["success", "color.status.success.bg"],
  ["onSuccess", "color.status.success.fg"],
  ["warning", "color.status.warning.bg"],
  ["onWarning", "color.status.warning.fg"],
  ["info", "color.status.info.bg"],
  ["onInfo", "color.status.info.fg"],
];

const STATUS_FIELDS = STATUS_ROLES.map(([p]) => p);

/** The ThemeExtension carrying status colors (danger is ColorScheme.error). */
const STATUS_COLORS_CLASS = `/// Status colors — not part of Material's ColorScheme (danger is colorScheme.error).
/// Read with: Theme.of(context).extension<StatusColors>()!
@immutable
class StatusColors extends ThemeExtension<StatusColors> {
  const StatusColors({
${STATUS_FIELDS.map((f) => `    required this.${f},`).join("\n")}
  });

${STATUS_FIELDS.map((f) => `  final Color ${f};`).join("\n")}

  @override
  StatusColors copyWith({
${STATUS_FIELDS.map((f) => `    Color? ${f},`).join("\n")}
  }) {
    return StatusColors(
${STATUS_FIELDS.map((f) => `      ${f}: ${f} ?? this.${f},`).join("\n")}
    );
  }

  @override
  StatusColors lerp(ThemeExtension<StatusColors>? other, double t) {
    if (other is! StatusColors) return this;
    return StatusColors(
${STATUS_FIELDS.map((f) => `      ${f}: Color.lerp(${f}, other.${f}, t)!,`).join("\n")}
    );
  }
}
`;

/** Governed Flutter blueprints as a copy-ready markdown doc (COMPONENTS.md). */
export function emitFlutterComponentsDoc(): string {
  const parts = [
    "# Governed components (Flutter)\n",
    "Copy these — they read colors from `Theme.of(context)` (the generated `appThemes`) and never hardcode one.",
    "Status colors come from the generated `StatusColors` extension.\n",
  ];
  for (const name of listComponentNames()) {
    const res = getComponentSpec(name, "flutter");
    if (res.ok && res.spec.code.flutter) {
      parts.push(`## ${name}\n\n\`\`\`dart\n${res.spec.code.flutter}\n\`\`\``);
    }
  }
  return parts.join("\n") + "\n";
}

/** Emit the N-mode controller (lib/theme/theme_controller.dart). */
export function emitFlutterController(): string {
  return `import 'package:flutter/material.dart';
import 'app_theme.dart';

/// Holds the active mode (any of appModes) and exposes its ThemeData.
/// N-mode: not limited to ThemeMode.light/dark — keyed by mode name.
class ThemeController extends ChangeNotifier {
  String _mode = defaultMode;
  String get mode => _mode;
  List<String> get modes => appModes;
  ThemeData get theme => appThemes[_mode] ?? appThemes[defaultMode]!;

  void setMode(String next) {
    if (appThemes.containsKey(next) && next != _mode) {
      _mode = next;
      notifyListeners();
    }
  }
}
`;
}
