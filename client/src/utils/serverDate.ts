/**
 * FocusTube - dates from the server.
 */

// Mongo datetimes come back without a time zone: treat them as UTC.
export const parseServerDate = (value: string): Date => {
  const hasZone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(value);
  return new Date(hasZone ? value : `${value}Z`);
};
