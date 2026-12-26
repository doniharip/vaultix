/** Kurs USD ke rupiah dari API publik. Hanya untuk tampilan, jadi angka yang aneh ditolak daripada ditampilkan. */
export async function fetchRate(url: string): Promise<number> {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`The rate API answered ${response.status}`);
  const rate = Math.round(Number(((await response.json()) as { rates?: { IDR?: unknown } }).rates?.IDR));
  if (!(rate >= 1_000 && rate <= 100_000)) throw new Error("The rate API returned an unusable rate");
  return rate;
}
