// JSX fixture (tailwind stack). Expected, exactly:
//   no-raw-class                      2  (both literals inside cn())
//   interactive-completeness-tailwind 1  (the "Bad" button only)
export function Buttons({ active, className, ...rest }) {
  return (
    <>
      <div className={cn("p-4 bg-blue-500", active && "text-red-600")} />

      {/* static class list with no state variants: flagged, even though an arrow function precedes it */}
      <button onClick={() => go()} className="px-4 py-2 bg-action-primary-bg">Bad</button>

      {/* class list built from a prop: unknowable from here, so not judged */}
      <button className={cn("px-4", className)}>Dynamic</button>

      {/* props are forwarded: they may carry the classes, so not judged */}
      <button {...rest}>Spread</button>

      <button
        onClick={() => go()}
        className="px-4 hover:bg-action-primary-hover active:bg-action-primary-active focus-visible:outline-focus-ring disabled:opacity-50"
      >
        Good
      </button>
    </>
  );
}
