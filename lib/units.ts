export const CM_PER_INCH = 2.54;
export const LB_PER_KG = 2.2046226218;

export function cmToFtIn(cm: number): { ft: number; inch: number } {
  const totalInches = Math.round(cm / CM_PER_INCH);
  return { ft: Math.floor(totalInches / 12), inch: totalInches % 12 };
}

export function ftInToCm(ft: number, inch: number): number {
  return (ft * 12 + inch) * CM_PER_INCH;
}

export function kgToLb(kg: number): number {
  return kg * LB_PER_KG;
}

export function lbToKg(lb: number): number {
  return lb / LB_PER_KG;
}

/** Round to one decimal place and drop a trailing ".0". */
export function formatOneDecimal(n: number): string {
  return String(Math.round(n * 10) / 10);
}
