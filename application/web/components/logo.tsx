import Link from "next/link";

export function Logo() {
  return (
    <Link href="/" className="logo" aria-label="Vaultix home">
      <i className="logo-mark" /><b>Vaultix</b><span>Escrow</span>
    </Link>
  );
}
