/**
 * Exact decimal arithmetic for invoice amounts, on bigint minor units. Amounts
 * come in as strings or numbers ("123.45", 123.45) and go out as FA(3) decimals.
 *
 * @module ksef/fa3/money
 */

/**
 * Parses a decimal into an integer scaled by 10^scale, rounding half away from zero.
 *
 * @param value - "1234.5", "-0.01", 12.3.
 * @param scale - Fraction digits kept.
 * @returns Scaled integer.
 * @throws When the value is not a decimal number.
 */
export function toScaled(value: string | number, scale: number): bigint {
     const text = typeof value === 'number' ? value.toFixed(Math.max(scale + 2, 8)) : value.trim();
     const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(text);
     if (!m) throw new Error(`Not a decimal amount: ${value}`);
     const [, sign, int, frac = ''] = m;
     const kept = (frac + '0'.repeat(scale)).slice(0, scale);
     let n = BigInt(int + kept);
     const rest = frac.slice(scale);
     if (rest && Number(rest[0]) >= 5) n += 1n;
     return sign ? -n : n;
}

/**
 * @param n - Scaled integer.
 * @param scale - Fraction digits.
 * @param minDigits - Minimum fraction digits printed (FA(3) amounts: 2).
 * @returns Decimal text without trailing zeros beyond `minDigits`, e.g. "1234.50".
 */
export function fromScaled(n: bigint, scale: number, minDigits = 0): string {
     const neg = n < 0n;
     const abs = (neg ? -n : n).toString().padStart(scale + 1, '0');
     const int = abs.slice(0, abs.length - scale) || '0';
     let frac = scale ? abs.slice(abs.length - scale) : '';
     while (frac.length > minDigits && frac.endsWith('0')) frac = frac.slice(0, -1);
     return `${neg ? '-' : ''}${int}${frac ? `.${frac}` : ''}`;
}

/**
 * Multiplies an amount in grosze by a percentage and rounds half away from zero.
 *
 * @param grosze - Net amount in minor units.
 * @param percent - VAT rate, e.g. 23.
 * @returns VAT in minor units.
 */
export function percentOf(grosze: bigint, percent: number): bigint {
     return roundDiv(grosze * BigInt(percent), 100n);
}

/**
 * Integer division rounding half away from zero.
 *
 * @param num - Dividend.
 * @param div - Divisor, positive.
 * @returns Rounded quotient.
 */
export function roundDiv(num: bigint, div: bigint): bigint {
     const q = num / div;
     const r = num % div;
     const absR = r < 0n ? -r : r;
     if (absR * 2n >= div) return num < 0n ? q - 1n : q + 1n;
     return q;
}

/**
 * Amount in grosze printed as an FA(3) TKwotowy ("1234.50").
 *
 * @param grosze - Minor units.
 * @returns Decimal with two fraction digits.
 */
export function formatAmount(grosze: bigint): string {
     return fromScaled(grosze, 2, 2);
}
