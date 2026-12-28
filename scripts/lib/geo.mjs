const rad = (d) => (d * Math.PI) / 180;
export function haversine(a, b) {
  const x = rad(b.lat - a.lat), y = rad(b.lng - a.lng);
  const h = Math.sin(x / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(y / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}
export const validCoord = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180 && !(lat === 0 && lng === 0);
/** bbox = [south, west, north, east] */
export const inBBox = (lat, lng, bb, pad = 0) => lat >= bb[0] - pad && lat <= bb[2] + pad && lng >= bb[1] - pad && lng <= bb[3] + pad;
