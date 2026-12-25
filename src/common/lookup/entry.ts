/**
 * A dictionary entry without the marks of the format it was asked for in: some
 * models write "<serendipity>" where the format says "<word>", or repeat the
 * word as its own original form. Works on an entry that is still coming in.
 */
export function tidyEntry(entry: string): string {
    const end = entry.indexOf('\n')
    const head = end < 0 ? entry : entry.slice(0, end)
    const rest = end < 0 ? '' : entry.slice(end)
    const word = head.replace(/<([^<>]*)>?/g, '$1')
    const [, plain, original] = word.match(/^\s*(.+?)\s*[(（]\s*(.+?)\s*[)）]\s*$/) ?? []
    const isRepeated = plain !== undefined && plain.toLowerCase() === original.toLowerCase()
    // "<" with a space after it is how etymologies write "from".
    return (isRepeated ? plain : word) + rest.replace(/<(?=\S)([^<>\n]*\S)>/g, '$1')
}
