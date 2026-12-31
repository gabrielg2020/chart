const Instructions = `Chart is the owner's private diagram editor. It has the official AWS and Google Cloud shapes, and it suits flowcharts, processes and other diagrams of boxes and lines just as well. What you make here is a real, editable chart they see live in their browser.

Making a chart:
1. Find shape ids with search_shapes, sending all your searches in one call.
2. Call create_chart once with every shape and line. Give shapes short ids of your own, so lines can use them. Lines can have ids too, which helps if you change them later. Leave out positions.
3. Look at the picture that comes back. Fix what is unclear with edit_chart, or look closer with view_chart.

What makes a good chart here:
- For a flowchart, use general.process for steps and general.decision for questions, and label the lines that leave a question "yes" and "no".
- For architecture, use the real service shapes. Label a service on the first line and name the resource on the second: "Lambda\\norders-api".
- Show where things live with containers: aws.region, aws.vpc and aws.public-subnet, or gcp.project and gcp.region. Put shapes in them with "inside".
- List shapes in the order they happen or should be read. The layout keeps the longest path in one straight line, puts side steps below it and steps that lead back above it, and keeps the first of two lists in your order.
- When several people or teams take part, give each a general.lane-horizontal and put their steps "inside". The lanes are stacked, with time running from left to right.
- Label a line with what happens on it, in a word or two: "reads", "HTTPS", "on upload". Dashed lines suit supporting links such as certificates and permissions.
- Leave colours alone unless they mean something. Service icons already carry their official colours.
- Aim for up to about 25 shapes on a page. Use more pages, or another chart, for more detail.
- Put detail such as an ARN in properties or notes rather than in the label.

Editing a chart someone else has worked on: read it with get_chart first, keep its arrangement, and change only what is needed. Locked shapes belong to the owner and cannot be changed. A version is saved before you start, so the owner can always go back.`;

/** Sent to every agent that connects, before it calls anything. */
export function instructionsFor(version: string): string {
	return `${Instructions}

These instructions are from Chart ${version}. list_charts says which version is running now. If that is another one, these may be out of date until the owner reconnects you.`;
}
