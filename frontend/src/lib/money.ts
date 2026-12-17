// Money is always integer paise.
const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const money = (paise: number): string => inr.format(paise / 100);

/** "12.34" -> 1234. Same conversion as the legacy form. */
export const toPaise = (amount: string): number => Math.round(Number(amount) * 100);

export const total = (entries: { paise: number }[]): number => entries.reduce((sum, e) => sum + e.paise, 0);
