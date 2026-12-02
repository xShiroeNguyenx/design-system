# Governed components (Flutter)

Copy these — they read colors from `Theme.of(context)` (the generated `appThemes`) and never hardcode one.
Status colors come from the generated `StatusColors` extension.

## button

```dart
// Governed buttons — colors from the ColorScheme; hover / pressed / focused are Material's.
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
);
```
## input

```dart
// Governed text field — border, fill and focus color come from the theme.
TextField(
  enabled: enabled,
  decoration: const InputDecoration(
    labelText: 'Email',
    hintText: 'you@example.com',
    border: OutlineInputBorder(),
  ),
);
```
## card

```dart
// Governed card — surface color, outline and elevation come from the theme.
Card(
  child: Padding(
    padding: const EdgeInsets.all(24),
    child: child,
  ),
);
```
## badge

```dart
// Governed badge — solid status fill with its paired foreground.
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
// and colorScheme.error / onError for danger.
```
## alert

```dart
// Governed alert — status is the accent edge; text stays on the surface.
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
);
```
## select

```dart
// Governed select — matches the text field.
DropdownButtonFormField<String>(
  value: value,
  onChanged: onChanged, // null disables it
  decoration: const InputDecoration(labelText: 'Plan', border: OutlineInputBorder()),
  items: const [
    DropdownMenuItem(value: 'starter', child: Text('Starter')),
    DropdownMenuItem(value: 'team', child: Text('Team')),
  ],
);
```
## checkbox

```dart
// Governed checkbox — the label is part of the tap target.
CheckboxListTile(
  value: value,
  onChanged: onChanged, // null disables it
  title: const Text('Remember me'),
  controlAffinity: ListTileControlAffinity.leading,
);
```
## switch

```dart
// Governed switch.
SwitchListTile(
  value: value,
  onChanged: onChanged, // null disables it
  title: const Text('Notifications'),
);
```
## tabs

```dart
// Governed tabs — the indicator and label colors come from the theme.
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
);
```
## modal

```dart
// Governed modal — focus trap, scrim and Esc/back handling are Material's.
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
);
```
## tooltip

```dart
// Governed tooltip — shown on hover, long-press and keyboard focus.
Tooltip(
  message: 'Copy to clipboard',
  child: IconButton(onPressed: onPressed, icon: const Icon(Icons.copy)),
);
```
## table

```dart
// Governed table.
DataTable(
  columns: const [DataColumn(label: Text('Rule')), DataColumn(label: Text('Severity'))],
  rows: const [
    DataRow(cells: [DataCell(Text('no-raw-color')), DataCell(Text('error'))]),
  ],
);
```
## link

```dart
// Governed link — text keeps the readable color; the accent is the underline.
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
);
```
