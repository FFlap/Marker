/** Cuts prose to fit `maximum` at the last whole word and marks the cut, instead of mid-word. */
export function cutAtWord(value: string, maximum: number) {
  const head = value.slice(0, maximum - 1);
  const space = head.search(/\s\S*$/);
  const cut = space > maximum * 0.6 ? head.slice(0, space) : head;
  return `${cut.replace(/[\s,;:.–—-]+$/, '')}…`;
}

/** Leaves prose that fits alone and cuts longer prose at a whole word. */
export function truncateProse(value: string, maximum: number) {
  return value.length <= maximum ? value : cutAtWord(value, maximum);
}
