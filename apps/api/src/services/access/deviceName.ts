type Rule = [pattern: RegExp, name: string];

/** In order, because most browsers also claim to be Chrome and Safari. */
const browsers: Rule[] = [
	[/\bEdg(?:e|A|iOS)?\//, 'Edge'],
	[/\bOPR\/|\bOpera\b/, 'Opera'],
	[/\bVivaldi\//, 'Vivaldi'],
	[/\bSamsungBrowser\//, 'Samsung Internet'],
	[/\bFirefox\/|\bFxiOS\//, 'Firefox'],
	[/\bChrome\/|\bCriOS\/|\bChromium\//, 'Chrome'],
	[/\bSafari\//, 'Safari'],
];

const systems: Rule[] = [
	[/\biPhone\b/, 'iPhone'],
	[/\biPad\b/, 'iPad'],
	[/\bAndroid\b/, 'Android'],
	[/\bWindows\b/, 'Windows'],
	[/\bMac OS X\b|\bMacintosh\b/, 'macOS'],
	[/\bCrOS\b/, 'ChromeOS'],
	[/\bLinux\b|\bX11\b/, 'Linux'],
];

function findName(rules: Rule[], userAgent: string): string | undefined {
	return rules.find(([pattern]) => pattern.test(userAgent))?.[1];
}

/** Such as `Chrome on Linux`. */
export function deviceName(userAgent: string): string {
	const browser = findName(browsers, userAgent);
	const system = findName(systems, userAgent);
	if (browser && system) return `${browser} on ${system}`;
	return browser ?? system ?? 'Unknown device';
}
