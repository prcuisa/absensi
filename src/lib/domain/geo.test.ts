import { describe, expect, it } from "vitest";
import { evaluateGeofences, haversineMeters, isValidCoordinate, type GeofenceLike } from "./geo";

const monas = { latitude: -6.175392, longitude: 106.827153 };

const office: GeofenceLike = {
  id: "g-office",
  name: "Kantor Pusat",
  latitude: monas.latitude,
  longitude: monas.longitude,
  radiusM: 100,
  allowedWorkModes: ["wfo"],
  isActive: true,
};

describe("haversineMeters", () => {
  it("is zero for identical points", () => {
    expect(haversineMeters(monas, monas)).toBe(0);
  });

  it("matches a known distance (Monas → Bundaran HI ≈ 2.3 km)", () => {
    const hi = { latitude: -6.194951, longitude: 106.823009 };
    const d = haversineMeters(monas, hi);
    expect(d).toBeGreaterThan(2_100);
    expect(d).toBeLessThan(2_400);
  });

  it("is symmetric", () => {
    const b = { latitude: -7.25, longitude: 112.75 };
    expect(haversineMeters(monas, b)).toBeCloseTo(haversineMeters(b, monas), 6);
  });
});

describe("isValidCoordinate", () => {
  it("rejects out-of-range and NaN values", () => {
    expect(isValidCoordinate({ latitude: 91, longitude: 0 })).toBe(false);
    expect(isValidCoordinate({ latitude: 0, longitude: -181 })).toBe(false);
    expect(isValidCoordinate({ latitude: Number.NaN, longitude: 0 })).toBe(false);
    expect(isValidCoordinate(monas)).toBe(true);
  });
});

describe("evaluateGeofences", () => {
  it("is inside when within the radius", () => {
    const p = { latitude: monas.latitude + 0.0005, longitude: monas.longitude }; // ~55 m
    const r = evaluateGeofences(p, [office], "wfo");
    expect(r.withinGeofence).toBe(true);
    expect(r.geofenceId).toBe("g-office");
    expect(r.distanceM).toBeGreaterThan(40);
    expect(r.distanceM).toBeLessThan(70);
  });

  it("is outside beyond the radius (GPS accuracy is not added to the radius)", () => {
    const p = { latitude: monas.latitude + 0.002, longitude: monas.longitude }; // ~220 m
    const r = evaluateGeofences(p, [office], "wfo");
    expect(r.withinGeofence).toBe(false);
    expect(r.distanceM).toBeGreaterThan(200);
  });

  it("ignores inactive geofences and those not allowing the work mode", () => {
    const inactive = { ...office, id: "g-off", isActive: false };
    expect(evaluateGeofences(monas, [inactive], "wfo").candidates).toBe(0);
    expect(evaluateGeofences(monas, [office], "field").candidates).toBe(0);
  });

  it("prefers a geofence the point is inside over a closer center it is outside of", () => {
    const small = { ...office, id: "small", radiusM: 10, latitude: monas.latitude + 0.0003 };
    const big = { ...office, id: "big", radiusM: 500, latitude: monas.latitude + 0.001 };
    const r = evaluateGeofences(monas, [small, big], "wfo");
    expect(r.geofenceId).toBe("big");
    expect(r.withinGeofence).toBe(true);
  });

  it("picks the nearest when outside all", () => {
    const far = { ...office, id: "far", latitude: monas.latitude + 0.05 };
    const near = { ...office, id: "near", latitude: monas.latitude + 0.01 };
    const r = evaluateGeofences(monas, [far, near], "wfo");
    expect(r.geofenceId).toBe("near");
    expect(r.withinGeofence).toBe(false);
  });
});
