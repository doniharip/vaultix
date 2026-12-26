/** Contracts whose source code was verified on BaseScan by hand. A new deployment has to be verified and added here. */
const VERIFIED = new Set([
  "0x5651c380EB2F5B7007E099f7B311f8F51666d052",
  "0x147753B0F044D77D89e704f5d265FDd529466364",
  "0x6c577ef10aFFf57d1C2EBc13DE8Dd2E9EbFe9eaB",
  "0x1fC29313A59cD895E734662908b776bBc8Ba548c",
].map((address) => address.toLowerCase()));

export const isVerified = (address: string) => VERIFIED.has(address.toLowerCase());

export function Verified({ address }: { address: string }) {
  if (!isVerified(address)) return null;
  return (
    <a className="verified" href={`https://sepolia.basescan.org/address/${address}#code`} target="_blank" rel="noreferrer" title="Read the source code on BaseScan">
      <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="8" fill="currentColor" /><path d="M4.6 8.3l2.3 2.3 4.5-4.9" fill="none" stroke="#000" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
      Verified<span className="sr-only"> source code on BaseScan</span>
    </a>
  );
}
