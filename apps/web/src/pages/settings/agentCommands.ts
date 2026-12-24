export function agentAddress(origin: string): string {
	return `${origin}/mcp`;
}

/** Ready to paste into a terminal. */
export function claudeCodeCommand(origin: string, secret: string): string {
	return `claude mcp add --scope user --transport http chart ${agentAddress(origin)} --header "Authorization: Bearer ${secret}"`;
}
