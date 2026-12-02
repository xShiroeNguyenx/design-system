/**
 * Tailwind and Flutter blueprints for the governed components.
 *
 * Tailwind: class strings built ONLY from the dsmcp preset's semantic utilities
 * (bg-bg-*, text-text-*, bg-status-*, outline-focus-ring, rounded-control…) —
 * never palette utilities — and every interactive element carries its required
 * state variants, so each blueprint passes the Tailwind rules as written.
 *
 * Flutter: Material widgets reading the generated ThemeData. Colors come from
 * `Theme.of(context).colorScheme` and the generated `StatusColors` extension;
 * no `Color(0x…)` / `Colors.*` literal appears, so each passes the Dart rule.
 * Material widgets implement hover / pressed / focused / disabled themselves —
 * the blueprint's job is to not override them. NOTE: like the generated theme,
 * these are not compile-verified here (no Dart toolchain in this environment).
 */

const TW_FOCUS =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

const twBadge = (label: string, tone: string): string =>
  `<span class="inline-flex items-center gap-1 px-3 py-1 rounded-pill border ${tone} text-xs font-semibold whitespace-nowrap">${label}</span>`;

const twAlert = (status: string, role: string, title: string, body: string): string =>
  `<div role="${role}" class="px-4 py-3 rounded-control border border-border-default border-s-4 border-s-status-${status}-bg bg-bg-subtle text-text-primary text-sm">
  <span class="block mb-1 font-semibold">${title}</span>${body}
</div>`;

export const TAILWIND_BLUEPRINTS: Record<string, string> = {
  badge: `<!-- Governed Tailwind badge — solid status fill + its paired fg. -->
${twBadge("Neutral", "border-border-default bg-bg-subtle text-text-secondary")}
${twBadge("Success", "border-status-success-bg bg-status-success-bg text-status-success-fg")}
${twBadge("Warning", "border-status-warning-bg bg-status-warning-bg text-status-warning-fg")}
${twBadge("Info", "border-status-info-bg bg-status-info-bg text-status-info-fg")}
${twBadge("Danger", "border-status-danger-bg bg-status-danger-bg text-status-danger-fg")}`,

  alert: `<!-- Governed Tailwind alert — status is the accent edge; text stays on the neutral surface. -->
${twAlert("success", "status", "Saved", "Your changes are live.")}
${twAlert("danger", "alert", "Payment failed", "Check the card number and try again.")}`,

  select: `<!-- Governed Tailwind select — native <select>, same field look as the input. -->
<select class="w-full px-3 py-2 rounded-control bg-bg-raised text-text-primary border border-border-default cursor-pointer
  hover:border-text-muted
  ${TW_FOCUS}
  disabled:bg-bg-subtle disabled:text-text-muted disabled:cursor-not-allowed">
  <option>Starter</option>
</select>`,

  checkbox: `<!-- Governed Tailwind checkbox — native input themed through accent-color. -->
<input type="checkbox" class="shrink-0 w-6 h-6 cursor-pointer accent-action-primary-bg
  hover:accent-action-primary-hover
  ${TW_FOCUS}
  disabled:opacity-50 disabled:cursor-not-allowed" />`,

  switch: `<!-- Governed Tailwind switch — a native checkbox with role="switch". -->
<input type="checkbox" role="switch" class="appearance-none relative shrink-0 w-10 h-6 rounded-pill bg-text-muted cursor-pointer transition-colors
  before:content-[''] before:absolute before:top-1 before:left-1 before:w-4 before:h-4 before:rounded-pill before:bg-bg-default before:transition-transform
  checked:bg-action-primary-bg checked:before:translate-x-4 checked:before:bg-action-primary-fg
  hover:bg-text-secondary checked:hover:bg-action-primary-hover
  ${TW_FOCUS}
  disabled:opacity-50 disabled:cursor-not-allowed" />`,

  tabs: `<!-- Governed Tailwind tabs — selection is driven by aria-selected. -->
<div role="tablist" class="flex flex-wrap gap-1 border-b border-border-default">
  <button type="button" role="tab" aria-selected="true" class="px-4 py-2 rounded-t-sm border-b-2 border-transparent bg-transparent text-text-secondary text-sm font-semibold cursor-pointer
    hover:text-text-primary hover:bg-bg-subtle active:bg-action-secondary-bg
    ${TW_FOCUS}
    disabled:text-text-muted disabled:cursor-not-allowed
    aria-selected:text-text-primary aria-selected:border-action-primary-bg">Overview</button>
</div>
<div role="tabpanel" class="py-4">Panel</div>`,

  modal: `<!-- Governed Tailwind modal — native <dialog>; open with dialog.showModal(). -->
<dialog class="w-[min(100%-2rem,480px)] p-0 rounded-surface border border-border-default bg-bg-raised text-text-primary shadow-modal backdrop:bg-overlay">
  <div class="px-6 py-4 border-b border-border-subtle text-xl font-semibold">Delete this theme?</div>
  <div class="p-6 text-text-secondary">This cannot be undone.</div>
  <form method="dialog" class="flex justify-end gap-3 px-6 py-4 border-t border-border-subtle">
    <!-- governed buttons go here: copy them from the button blueprint -->
  </form>
</dialog>`,

  tooltip: `<!-- Governed Tailwind tooltip — shows on hover and on keyboard focus of the trigger inside. -->
<span class="group relative inline-flex">
  <!-- trigger: a governed button with aria-describedby="tip" -->
  <span role="tooltip" id="tip" class="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-3 py-1 rounded-sm bg-text-primary text-bg-default text-xs whitespace-nowrap opacity-0 pointer-events-none transition-opacity
    group-hover:opacity-100 group-focus-within:opacity-100">Hint</span>
</span>`,

  table: `<!-- Governed Tailwind table (non-interactive). -->
<table class="w-full border-collapse text-sm text-text-primary">
  <thead>
    <tr><th scope="col" class="px-4 py-2 bg-bg-subtle text-text-secondary border-b border-border-default font-semibold text-left">Name</th></tr>
  </thead>
  <tbody>
    <tr><td class="px-4 py-3 border-b border-border-subtle">Value</td></tr>
  </tbody>
</table>`,

  link: `<!-- Governed Tailwind link — the accent lives in the underline, not the text color. -->
<a href="/docs" class="rounded-sm text-text-primary underline decoration-2 decoration-action-primary-bg underline-offset-4
  hover:bg-bg-subtle active:text-text-secondary
  ${TW_FOCUS}">Read the docs</a>`,
};

export const FLUTTER_BLUEPRINTS: Record<string, string> = {
  button: `// Governed buttons — colors from the ColorScheme; hover / pressed / focused are Material's.
// Disabled: pass onPressed: null. Never restyle a state by hand.
final scheme = Theme.of(context).colorScheme;

FilledButton(onPressed: onPressed, child: const Text('Primary'));

OutlinedButton(onPressed: onPressed, child: const Text('Secondary'));

FilledButton(
  style: FilledButton.styleFrom(
    backgroundColor: scheme.error,
    foregroundColor: scheme.onError,
  ),
  onPressed: onPressed,
  child: const Text('Danger'),
);`,

  input: `// Governed text field — border, fill and focus color come from the theme.
TextField(
  enabled: enabled,
  decoration: const InputDecoration(
    labelText: 'Email',
    hintText: 'you@example.com',
    border: OutlineInputBorder(),
  ),
);`,

  card: `// Governed card — surface color, outline and elevation come from the theme.
Card(
  child: Padding(
    padding: const EdgeInsets.all(24),
    child: child,
  ),
);`,

  badge: `// Governed badge — solid status fill with its paired foreground.
final status = Theme.of(context).extension<StatusColors>()!;

Container(
  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
  decoration: ShapeDecoration(color: status.success, shape: const StadiumBorder()),
  child: Text(
    'Success',
    style: Theme.of(context).textTheme.labelSmall?.copyWith(color: status.onSuccess),
  ),
);
// Other variants: status.warning / onWarning, status.info / onInfo,
// and colorScheme.error / onError for danger.`,

  alert: `// Governed alert — status is the accent edge; text stays on the surface.
final scheme = Theme.of(context).colorScheme;
final status = Theme.of(context).extension<StatusColors>()!;

Semantics(
  liveRegion: true,
  child: Container(
    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
    decoration: BoxDecoration(
      color: scheme.surface,
      border: Border(left: BorderSide(color: status.success, width: 4)),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Saved', style: Theme.of(context).textTheme.titleSmall),
        const Text('Your changes are live.'),
      ],
    ),
  ),
);`,

  select: `// Governed select — matches the text field.
DropdownButtonFormField<String>(
  value: value,
  onChanged: onChanged, // null disables it
  decoration: const InputDecoration(labelText: 'Plan', border: OutlineInputBorder()),
  items: const [
    DropdownMenuItem(value: 'starter', child: Text('Starter')),
    DropdownMenuItem(value: 'team', child: Text('Team')),
  ],
);`,

  checkbox: `// Governed checkbox — the label is part of the tap target.
CheckboxListTile(
  value: value,
  onChanged: onChanged, // null disables it
  title: const Text('Remember me'),
  controlAffinity: ListTileControlAffinity.leading,
);`,

  switch: `// Governed switch.
SwitchListTile(
  value: value,
  onChanged: onChanged, // null disables it
  title: const Text('Notifications'),
);`,

  tabs: `// Governed tabs — the indicator and label colors come from the theme.
DefaultTabController(
  length: 2,
  child: Column(
    children: [
      const TabBar(tabs: [Tab(text: 'Overview'), Tab(text: 'Activity')]),
      Expanded(
        child: TabBarView(children: [overview, activity]),
      ),
    ],
  ),
);`,

  modal: `// Governed modal — focus trap, scrim and Esc/back handling are Material's.
final scheme = Theme.of(context).colorScheme;

showDialog<bool>(
  context: context,
  builder: (context) => AlertDialog(
    title: const Text('Delete this theme?'),
    content: const Text('This cannot be undone.'),
    actions: [
      TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancel')),
      FilledButton(
        style: FilledButton.styleFrom(backgroundColor: scheme.error, foregroundColor: scheme.onError),
        onPressed: () => Navigator.pop(context, true),
        child: const Text('Delete'),
      ),
    ],
  ),
);`,

  tooltip: `// Governed tooltip — shown on hover, long-press and keyboard focus.
Tooltip(
  message: 'Copy to clipboard',
  child: IconButton(onPressed: onPressed, icon: const Icon(Icons.copy)),
);`,

  table: `// Governed table.
DataTable(
  columns: const [DataColumn(label: Text('Rule')), DataColumn(label: Text('Severity'))],
  rows: const [
    DataRow(cells: [DataCell(Text('no-raw-color')), DataCell(Text('error'))]),
  ],
);`,

  link: `// Governed link — text keeps the readable color; the accent is the underline.
final scheme = Theme.of(context).colorScheme;

InkWell(
  onTap: onTap,
  child: Text(
    'Read the docs',
    style: TextStyle(
      color: scheme.onSurface,
      decoration: TextDecoration.underline,
      decorationColor: scheme.primary,
      decorationThickness: 2,
    ),
  ),
);`,
};
