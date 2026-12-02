// JSX / CSS-in-JS fixture (css-vars stack). Expected, exactly:
//   no-raw-color             3  (2 in the Cta template, 1 in the inline style)
//   no-raw-spacing           4  (12px + 18px in Cta, 16px in Wrapped, numeric 12 inline)
//   no-raw-radius            1  ("6px" inline; the interpolated radius is NOT flagged)
//   interactive-completeness 1  (Cta: only :hover — Wrapped and Ok must not fire)
import styled from "styled-components";

const Cta = styled.button`
  background: #3b82f6;
  padding: 12px 18px;
  border-radius: ${(p) => p.radius}px;
  ${focusRing};
  &:hover { background: #1d4ed8; }
`;

const Wrapped = styled(Cta)`
  margin: 16px;
`;

const Ok = styled.button`
  background: var(--color-action-primary-bg);
  padding: var(--space-2) var(--space-4);
  &:hover { background: var(--color-action-primary-hover); }
  &:active { background: var(--color-action-primary-active); }
  &:focus-visible { outline: var(--focus-width) solid var(--color-focus-ring); }
  &:disabled { opacity: var(--opacity-disabled); }
`;

export function Card({ color, onClose, ...rest }) {
  return (
    <div style={{ color: "#111827", padding: 12, opacity: 0.5, background: color, borderRadius: "6px", lineHeight: 1.5 }} {...rest}>
      <button onClick={() => onClose()} style={{ margin: 0 }}>x</button>
    </div>
  );
}
