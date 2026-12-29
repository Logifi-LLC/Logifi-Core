/** Object path in the flight-signatures bucket. Unique per attempt so ink cannot be replaced. */
export function flightSignatureInkObjectPath(
  userId: string,
  entryId: string,
  attemptId: string,
  ext: string
): string {
  return `${userId}/${entryId}-${attemptId}.${ext}`
}
