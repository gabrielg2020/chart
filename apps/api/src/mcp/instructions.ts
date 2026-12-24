/** Sent to every agent that connects, before it calls anything. */
export const Instructions = `Chart is the owner's private diagram editor for AWS and Google Cloud architecture. What you make here is a real, editable chart they see live in their browser.

Making a chart:
1. Find shape ids with search_shapes, sending all your searches in one call.
2. Call create_chart once with every shape and line. Give shapes short ids of your own, so lines can use them. Leave out positions.
3. Look at the picture that comes back. Fix what is unclear with edit_chart, or look closer with view_chart.

What makes a good chart here:
- Use the real service shapes. Label a service on the first line and name the resource on the second: "Lambda\\norders-api".
- Show where things live with containers: aws.region, aws.vpc and aws.public-subnet, or gcp.project and gcp.region. Put shapes in them with "inside".
- Label a line with what happens on it, in a word or two: "reads", "HTTPS", "on upload". Dashed lines suit supporting links such as certificates and permissions.
- Leave colours alone unless they mean something. Service icons already carry their official colours.
- Aim for up to about 25 shapes on a page. Use more pages, or another chart, for more detail.
- Put detail such as an ARN in properties or notes rather than in the label.

Editing a chart someone else has worked on: read it with get_chart first, keep its arrangement, and change only what is needed. Locked shapes belong to the owner and cannot be changed. A version is saved before you start, so the owner can always go back.`;
