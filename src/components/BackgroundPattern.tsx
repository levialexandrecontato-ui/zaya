import { BLOB_TALL_PATH, BLOB_TALL_VIEWBOX, BLOB_WIDE_PATH, BLOB_WIDE_VIEWBOX } from "./brand-paths";

// Formas orgânicas tom sobre tom + grade fina, fixas atrás de todo o site.
export function BackgroundPattern() {
  return <div className="background-pattern" aria-hidden="true">
    <svg className="pattern-tall" viewBox={BLOB_TALL_VIEWBOX} preserveAspectRatio="xMidYMid slice"><path d={BLOB_TALL_PATH} /></svg>
    <svg className="pattern-wide" viewBox={BLOB_WIDE_VIEWBOX} preserveAspectRatio="xMidYMid slice"><path d={BLOB_WIDE_PATH} /></svg>
  </div>;
}

export function SectionPattern() {
  return <div className="section-pattern" aria-hidden="true">
    <svg className="pattern-tall" viewBox={BLOB_TALL_VIEWBOX} preserveAspectRatio="xMidYMid slice"><path d={BLOB_TALL_PATH} /></svg>
    <svg className="pattern-wide" viewBox={BLOB_WIDE_VIEWBOX} preserveAspectRatio="xMidYMid slice"><path d={BLOB_WIDE_PATH} /></svg>
  </div>;
}
