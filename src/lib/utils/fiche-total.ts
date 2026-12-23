/**
 * One rule for what a fiche costs, shared by the form, the receipt, the lists
 * and the calendar. It mirrors `close_fiche()` and `bilancio()` in the database:
 * the agreed total replaces the sum of the lines, then coupons come off it.
 */

/** Rounds to the cent. The epsilon keeps 1.005 from landing on 1.00. */
export function toCents(amount: number): number {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

/** Sum of the lines. A product line's final_price already covers all its pieces. */
export function sumLines(...groups: { final_price: number }[][]): number {
  return toCents(groups.flat().reduce((sum, line) => sum + line.final_price, 0));
}

export function amountDue(subtotal: number, totalOverride: number | null, coupons: number): number {
  return Math.max(0, toCents((totalOverride ?? subtotal) - coupons));
}
