export const windowChoices = [
  { value: '6', label: '6 hours' },
  { value: '24', label: '24 hours' },
  { value: '168', label: '7 days' },
]

/**
 * Reads the window from the address.
 * @param value The hours query value.
 * @param fallbackHours The window of a page opened without one.
 * @returns One of the offered windows, in hours.
 */
export const windowHoursFrom = (value: string | null, fallbackHours = 24): number =>
  Number(windowChoices.find((choice) => choice.value === value)?.value ?? fallbackHours)
