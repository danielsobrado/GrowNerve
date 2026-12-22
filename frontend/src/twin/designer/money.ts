export function money(amount: number, currency: string): string {
  try { return amount.toLocaleString(undefined, { style: "currency", currency }); } catch { return `${amount.toFixed(2)} ${currency}`; }
}
