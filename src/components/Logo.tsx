import Image from "next/image";

export function Logo({ light = false }: { light?: boolean }) {
  return <Image src="/images/logo.png" alt="Zaya Fest" width={1592} height={356} className={`logo${light ? " logo-light" : ""}`} preload unoptimized />;
}
