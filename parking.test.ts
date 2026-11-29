import { describe, it, expect } from "vitest";
import { calculateFee } from "@/lib/parking";

const t0 = new Date("2026-01-01T10:00:00Z");
const after = (min: number) => new Date(t0.getTime() + min * 60000);

describe("calculateFee", () => {
  it("charges a minimum of one hour", () => expect(calculateFee("car", t0, after(5))).toBe(40));
  it("bills each started hour", () => expect(calculateFee("car", t0, after(61))).toBe(80));
  it("uses the bike rate", () => expect(calculateFee("bike", t0, after(150))).toBe(60));
});
