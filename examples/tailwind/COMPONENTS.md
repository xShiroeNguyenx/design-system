# Governed components (Tailwind)

Copy these class strings — they use semantic preset utilities only.

## button

```html
<!-- Governed Tailwind button — copy the class strings. Variants cover every mode
     via the data-theme preset (theme/tokens.css). Use semantic utilities only. -->
<button class="inline-flex items-center gap-2 px-4 py-2 rounded-control font-semibold
  bg-action-primary-bg text-action-primary-fg
  hover:bg-action-primary-hover active:bg-action-primary-active
  focus-visible:outline focus-visible:outline-2 focus-visible:outline-action-primary-focus
  disabled:bg-action-primary-disabled disabled:text-text-muted disabled:cursor-not-allowed">Primary</button>

<button class="inline-flex items-center gap-2 px-4 py-2 rounded-control font-semibold
  bg-action-secondary-bg text-action-secondary-fg
  hover:bg-action-secondary-hover active:bg-action-secondary-active
  focus-visible:outline focus-visible:outline-2 focus-visible:outline-action-secondary-focus
  disabled:bg-action-secondary-disabled disabled:text-text-muted disabled:cursor-not-allowed">Secondary</button>

<button class="inline-flex items-center gap-2 px-4 py-2 rounded-control font-semibold
  bg-action-danger-bg text-action-danger-fg
  hover:bg-action-danger-hover active:bg-action-danger-active
  focus-visible:outline focus-visible:outline-2 focus-visible:outline-action-danger-focus
  disabled:bg-action-danger-disabled disabled:text-text-muted disabled:cursor-not-allowed">Danger</button>
```
## input

```html
<!-- Governed Tailwind input — semantic utilities, full state matrix. -->
<input class="w-full px-3 py-2 rounded-control bg-bg-raised text-text-primary border border-border-default
  placeholder:text-text-muted hover:border-text-muted
  focus-visible:outline focus-visible:outline-2 focus-visible:outline-action-primary-focus
  disabled:bg-bg-subtle disabled:text-text-muted disabled:cursor-not-allowed" />
```
## card

```html
<!-- Governed Tailwind card (non-interactive). -->
<div class="bg-bg-raised text-text-primary border border-border-default rounded-surface shadow-card p-6">…</div>
```
## badge

```html
<!-- Governed Tailwind badge — solid status fill + its paired fg. -->
<span class="inline-flex items-center gap-1 px-3 py-1 rounded-pill border border-border-default bg-bg-subtle text-text-secondary text-xs font-semibold whitespace-nowrap">Neutral</span>
<span class="inline-flex items-center gap-1 px-3 py-1 rounded-pill border border-status-success-bg bg-status-success-bg text-status-success-fg text-xs font-semibold whitespace-nowrap">Success</span>
<span class="inline-flex items-center gap-1 px-3 py-1 rounded-pill border border-status-warning-bg bg-status-warning-bg text-status-warning-fg text-xs font-semibold whitespace-nowrap">Warning</span>
<span class="inline-flex items-center gap-1 px-3 py-1 rounded-pill border border-status-info-bg bg-status-info-bg text-status-info-fg text-xs font-semibold whitespace-nowrap">Info</span>
<span class="inline-flex items-center gap-1 px-3 py-1 rounded-pill border border-status-danger-bg bg-status-danger-bg text-status-danger-fg text-xs font-semibold whitespace-nowrap">Danger</span>
```
## alert

```html
<!-- Governed Tailwind alert — status is the accent edge; text stays on the neutral surface. -->
<div role="status" class="px-4 py-3 rounded-control border border-border-default border-s-4 border-s-status-success-bg bg-bg-subtle text-text-primary text-sm">
  <span class="block mb-1 font-semibold">Saved</span>Your changes are live.
</div>
<div role="alert" class="px-4 py-3 rounded-control border border-border-default border-s-4 border-s-status-danger-bg bg-bg-subtle text-text-primary text-sm">
  <span class="block mb-1 font-semibold">Payment failed</span>Check the card number and try again.
</div>
```
## select

```html
<!-- Governed Tailwind select — native <select>, same field look as the input. -->
<select class="w-full px-3 py-2 rounded-control bg-bg-raised text-text-primary border border-border-default cursor-pointer
  hover:border-text-muted
  focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring
  disabled:bg-bg-subtle disabled:text-text-muted disabled:cursor-not-allowed">
  <option>Starter</option>
</select>
```
## checkbox

```html
<!-- Governed Tailwind checkbox — native input themed through accent-color. -->
<input type="checkbox" class="shrink-0 w-6 h-6 cursor-pointer accent-action-primary-bg
  hover:accent-action-primary-hover
  focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring
  disabled:opacity-50 disabled:cursor-not-allowed" />
```
## switch

```html
<!-- Governed Tailwind switch — a native checkbox with role="switch". -->
<input type="checkbox" role="switch" class="appearance-none relative shrink-0 w-10 h-6 rounded-pill bg-text-muted cursor-pointer transition-colors
  before:content-[''] before:absolute before:top-1 before:left-1 before:w-4 before:h-4 before:rounded-pill before:bg-bg-default before:transition-transform
  checked:bg-action-primary-bg checked:before:translate-x-4 checked:before:bg-action-primary-fg
  hover:bg-text-secondary checked:hover:bg-action-primary-hover
  focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring
  disabled:opacity-50 disabled:cursor-not-allowed" />
```
## tabs

```html
<!-- Governed Tailwind tabs — selection is driven by aria-selected. -->
<div role="tablist" class="flex flex-wrap gap-1 border-b border-border-default">
  <button type="button" role="tab" aria-selected="true" class="px-4 py-2 rounded-t-sm border-b-2 border-transparent bg-transparent text-text-secondary text-sm font-semibold cursor-pointer
    hover:text-text-primary hover:bg-bg-subtle active:bg-action-secondary-bg
    focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring
    disabled:text-text-muted disabled:cursor-not-allowed
    aria-selected:text-text-primary aria-selected:border-action-primary-bg">Overview</button>
</div>
<div role="tabpanel" class="py-4">Panel</div>
```
## modal

```html
<!-- Governed Tailwind modal — native <dialog>; open with dialog.showModal(). -->
<dialog class="w-[min(100%-2rem,480px)] p-0 rounded-surface border border-border-default bg-bg-raised text-text-primary shadow-modal backdrop:bg-overlay">
  <div class="px-6 py-4 border-b border-border-subtle text-xl font-semibold">Delete this theme?</div>
  <div class="p-6 text-text-secondary">This cannot be undone.</div>
  <form method="dialog" class="flex justify-end gap-3 px-6 py-4 border-t border-border-subtle">
    <!-- governed buttons go here: copy them from the button blueprint -->
  </form>
</dialog>
```
## tooltip

```html
<!-- Governed Tailwind tooltip — shows on hover and on keyboard focus of the trigger inside. -->
<span class="group relative inline-flex">
  <!-- trigger: a governed button with aria-describedby="tip" -->
  <span role="tooltip" id="tip" class="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-3 py-1 rounded-sm bg-text-primary text-bg-default text-xs whitespace-nowrap opacity-0 pointer-events-none transition-opacity
    group-hover:opacity-100 group-focus-within:opacity-100">Hint</span>
</span>
```
## table

```html
<!-- Governed Tailwind table (non-interactive). -->
<table class="w-full border-collapse text-sm text-text-primary">
  <thead>
    <tr><th scope="col" class="px-4 py-2 bg-bg-subtle text-text-secondary border-b border-border-default font-semibold text-left">Name</th></tr>
  </thead>
  <tbody>
    <tr><td class="px-4 py-3 border-b border-border-subtle">Value</td></tr>
  </tbody>
</table>
```
## link

```html
<!-- Governed Tailwind link — the accent lives in the underline, not the text color. -->
<a href="/docs" class="rounded-sm text-text-primary underline decoration-2 decoration-action-primary-bg underline-offset-4
  hover:bg-bg-subtle active:text-text-secondary
  focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring">Read the docs</a>
```
