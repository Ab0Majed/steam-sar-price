/**
 * Millennium hands backend replies over as JSON text, sometimes wrapped twice: "" arrives as '""' and
 * false as 'false', which are both truthy. This turns any of those forms back into the real value.
 */
export function reply<T = any>(value: unknown): T {
	let v = value;
	for (let i = 0; i < 3 && typeof v === 'string' && v; i++) {
		try {
			v = JSON.parse(v);
		} catch {
			break; // plain text, such as an error message
		}
	}
	return v as T;
}
