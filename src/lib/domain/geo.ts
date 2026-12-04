import type { WorkMode } from "./types";

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

export interface GeofenceLike extends GeoPoint {
  id: string;
  name: string;
  radiusM: number;
  allowedWorkModes: WorkMode[];
  isActive: boolean;
}

export interface GeofenceEvaluation {
  /** Nearest active geofence that allows the work mode, if any is configured. */
  geofenceId: string | null;
  geofenceName: string | null;
  /** Distance in meters from the nearest geofence center. */
  distanceM: number | null;
  /** True when the point (accounting for GPS accuracy) is inside a matching geofence. */
  withinGeofence: boolean;
  /** Number of geofences considered for this work mode. */
  candidates: number;
}

const EARTH_RADIUS_M = 6_371_008.8;

const toRad = (deg: number) => (deg * Math.PI) / 180;

/** Great-circle distance in meters (haversine). */
export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function isValidCoordinate(p: GeoPoint): boolean {
  return (
    Number.isFinite(p.latitude) &&
    Number.isFinite(p.longitude) &&
    p.latitude >= -90 &&
    p.latitude <= 90 &&
    p.longitude >= -180 &&
    p.longitude <= 180
  );
}

/**
 * Finds the nearest geofence that accepts the given work mode and decides
 * whether the employee is inside it.
 *
 * The GPS accuracy radius is NOT added to the geofence radius: a fix with a
 * 300 m uncertainty must not let someone check in from 300 m away. Poor
 * accuracy is handled separately by the risk engine.
 */
export function evaluateGeofences(
  point: GeoPoint,
  geofences: GeofenceLike[],
  workMode: WorkMode,
): GeofenceEvaluation {
  const candidates = geofences.filter((g) => g.isActive && g.allowedWorkModes.includes(workMode));
  if (candidates.length === 0) {
    return { geofenceId: null, geofenceName: null, distanceM: null, withinGeofence: false, candidates: 0 };
  }

  // Prefer a geofence we are inside; otherwise the closest one.
  const [{ g, d }] = candidates
    .map((g) => ({ g, d: haversineMeters(point, g) }))
    .sort((a, b) => Number(a.d > a.g.radiusM) - Number(b.d > b.g.radiusM) || a.d - b.d);
  return {
    geofenceId: g.id,
    geofenceName: g.name,
    distanceM: Math.round(d * 10) / 10,
    withinGeofence: d <= g.radiusM,
    candidates: candidates.length,
  };
}
