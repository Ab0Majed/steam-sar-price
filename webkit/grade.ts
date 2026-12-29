export function grade(final:number, low:number, initial=final, high=final, ends=0) {
    const neutral = ['السعر الحالي', '#9cdbff'];
    if (ends > 0 && ends <= Date.now()) return ['انتهى العرض', '#9cdbff'];
    if (final <= low) {
        return initial > final || high > final ? ['بأقل سعر مسجّل', '#85e4b2'] : neutral;
    }
    if (final * 100 <= low * 115) return ['قريب من أقل سعر', '#ffd67c'];
    return ['سبق ونزلت بأرخص', '#ffaaa2'];
}
