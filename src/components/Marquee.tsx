const items = ["Pegue e Monte e personalizados", "Jacareí - SP", "Reserve a data da sua festa", "Kits de decoração para momentos especiais"];

function row(copy: string) {
  return items.flatMap(item => [<span key={`${copy}-${item}`}>{item}</span>, <i key={`${copy}-${item}-dot`} />]);
}

export function Marquee() {
  return <div className="marquee" aria-hidden="true"><div className="marquee-track">{row("a")}{row("b")}</div></div>;
}
