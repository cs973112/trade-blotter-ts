/** A complete calendar date from <input type="date">, such as "2026-03-08". */
const COMPLETE_DATE = /^\d{4}-\d{2}-\d{2}$/

/**
 * Whether a date control is finished: empty, or a complete calendar date, and not partly typed.
 * A pause while the year, month or day is still being entered is not finished.
 */
export function dateEntryFinished(value: string, partlyTyped: boolean): boolean {
  if (partlyTyped) return false
  return value === '' || COMPLETE_DATE.test(value)
}

/** Both From and To are finished, so the range can be applied. */
export function dateRangeFinished(
  fromDate: string,
  toDate: string,
  fromPartlyTyped: boolean,
  toPartlyTyped: boolean,
): boolean {
  return dateEntryFinished(fromDate, fromPartlyTyped) && dateEntryFinished(toDate, toPartlyTyped)
}

/**
 * A date field that has keyboard focus and has received a key is still being edited: a pause
 * between digits of the year, month or day is not finished. Calendar picks do not set this.
 */
export function dateFieldStillEditing(focused: boolean, keyboardEditing: boolean): boolean {
  return focused && keyboardEditing
}
