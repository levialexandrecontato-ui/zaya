import { LOGO_PATH, LOGO_VIEWBOX } from "./brand-paths";

export function Logo({ light = false, className = "" }: { light?: boolean; className?: string }) {
  return <svg className={`logo${light ? " logo-light" : ""}${className ? ` ${className}` : ""}`} viewBox={LOGO_VIEWBOX} role="img" aria-label="Zaya Fest"><path d={LOGO_PATH} /></svg>;
}
