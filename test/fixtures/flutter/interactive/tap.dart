// Flutter interaction fixture. Expected, exactly: interactive-completeness-dart x3.
import 'package:flutter/material.dart';

class Demo extends StatelessWidget {
  const Demo({super.key});

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        // VIOLATION: a hand-made button — no hover / focus / pressed, not focusable
        GestureDetector(
          onTap: () => debugPrint('tap'),
          child: Container(padding: const EdgeInsets.all(12), child: const Text('Save')),
        ),

        // OK: a drag surface is not a button
        GestureDetector(onPanUpdate: (d) {}, child: const SizedBox(height: 40)),

        // dsmcp-ignore interactive-completeness: canvas hit-testing, focus handled by the parent
        GestureDetector(onTapUp: (d) {}, child: const SizedBox(height: 40)),

        // VIOLATION: ink feedback switched off
        TextButton(
          style: TextButton.styleFrom(splashFactory: NoSplash.splashFactory),
          onPressed: () {},
          child: const Text('Quiet'),
        ),

        // VIOLATION: every state layer made transparent
        FilledButton(
          style: ButtonStyle(overlayColor: WidgetStatePropertyAll(Colors.transparent)),
          onPressed: () {},
          child: const Text('Flat'),
        ),

        // OK: Material control with its states intact
        FilledButton(onPressed: () {}, child: const Text('Primary')),
      ],
    );
  }
}
