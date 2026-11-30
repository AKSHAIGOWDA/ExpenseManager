/**
 * Strict integer-paise monetary utilities for INR (₹).
 * Never uses JavaScript floating-point arithmetic on monetary values.
 */

const indianIntFormatter = new Intl.NumberFormat("en-IN");

/**
 * Parses a decimal INR string (e.g. "1,250.50", "500", "₹99.5") into exact integer paise.
 * Throws if invalid, negative, or has more than 2 decimal places.
 */
export function parseRupeesToPaise(raw: string): number {
  const cleaned = raw.replace(/[₹,\s]/g, "").trim();
  if (!cleaned) {
    throw new Error("Amount is required");
  }
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    throw new Error("Enter a valid non-negative INR amount with up to 2 decimal places");
  }
  const [wholeStr, fracStr = ""] = cleaned.split(".");
  const whole = Number.parseInt(wholeStr, 10);
  const paisePart = Number.parseInt(fracStr.padEnd(2, "0"), 10);
  const total = whole * 100 + paisePart;
  if (!Number.isSafeInteger(total)) {
    throw new Error("Amount exceeds safe integer range");
  }
  return total;
}

/**
 * Parses a percentage string (e.g. "33.33", "50", "12.5") into integer basis points (100% = 10000 bps).
 */
export function parsePercentToBps(raw: string): number {
  const cleaned = raw.replace(/[%\s]/g, "").trim();
  if (!cleaned) return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    throw new Error("Enter a valid percentage with up to 2 decimal places");
  }
  const [wholeStr, fracStr = ""] = cleaned.split(".");
  const bps = Number.parseInt(wholeStr, 10) * 100 + Number.parseInt(fracStr.padEnd(2, "0"), 10);
  if (bps < 0 || bps > 10000) {
    throw new Error("Percentage must be between 0 and 100");
  }
  return bps;
}

/**
 * Formats integer paise to INR string using Indian grouping (e.g. ₹1,25,000.50).
 */
export function formatPaise(
  paise: number,
  options: { showSign?: boolean; omitZeroDecimals?: boolean } = {},
): string {
  const safe = Math.trunc(paise);
  const isNeg = safe < 0;
  const abs = Math.abs(safe);
  const rupees = Math.trunc(abs / 100);
  const remPaise = abs % 100;

  const formattedRupees = indianIntFormatter.format(rupees);
  const decimals =
    options.omitZeroDecimals && remPaise === 0
      ? ""
      : `.${String(remPaise).padStart(2, "0")}`;

  const prefix = isNeg ? "-" : options.showSign && safe > 0 ? "+" : "";
  return `${prefix}₹${formattedRupees}${decimals}`;
}

/**
 * Formats integer paise to plain decimal string for form inputs (e.g. 125050 -> "1250.50").
 */
export function paiseToInputString(paise: number): string {
  const safe = Math.max(0, Math.trunc(paise));
  const rupees = Math.trunc(safe / 100);
  const rem = safe % 100;
  return rem === 0 ? String(rupees) : `${rupees}.${String(rem).padStart(2, "0")}`;
}
