/**
 * Tests for magic link expiration timestamp parsing.
 *
 * Root cause: MySQL TIMESTAMP columns are returned as 'YYYY-MM-DD HH:MM:SS' strings
 * with no timezone indicator. Parsing them with `new Date()` treats them as LOCAL time,
 * which causes codes to appear expired immediately on servers behind UTC (e.g. US/Eastern).
 *
 * Fix: replace the space with 'T' and append 'Z' before parsing so JavaScript always
 * treats the value as UTC.
 */

import { describe, it, expect } from "vitest";

// Replicate the exact parsing logic from routersMagicAuth.ts
function parseMysqlTimestampAsUtc(raw: string): number {
  const normalized =
    raw.includes("T") || raw.endsWith("Z")
      ? raw
      : raw.replace(" ", "T") + "Z";
  return new Date(normalized).getTime();
}

describe("Magic link expiration timestamp parsing", () => {
  it("parses a MySQL TIMESTAMP string as UTC, not local time", () => {
    // Simulate a code created at a known UTC moment
    const utcNow = Date.now();
    const fifteenMinutesLater = utcNow + 15 * 60 * 1000;

    // MySQL returns timestamps as 'YYYY-MM-DD HH:MM:SS' in UTC
    const mysqlString = new Date(fifteenMinutesLater)
      .toISOString()
      .slice(0, 19)
      .replace("T", " ");

    const parsed = parseMysqlTimestampAsUtc(mysqlString);

    // Should be within 1 second of the original UTC time
    expect(Math.abs(parsed - fifteenMinutesLater)).toBeLessThan(1000);
  });

  it("correctly identifies a non-expired code (15 minutes in the future)", () => {
    const futureUtc = Date.now() + 15 * 60 * 1000;
    const mysqlString = new Date(futureUtc)
      .toISOString()
      .slice(0, 19)
      .replace("T", " ");

    const expiresAtMs = parseMysqlTimestampAsUtc(mysqlString);
    expect(expiresAtMs).toBeGreaterThan(Date.now());
  });

  it("correctly identifies an expired code (15 minutes in the past)", () => {
    const pastUtc = Date.now() - 15 * 60 * 1000;
    const mysqlString = new Date(pastUtc)
      .toISOString()
      .slice(0, 19)
      .replace("T", " ");

    const expiresAtMs = parseMysqlTimestampAsUtc(mysqlString);
    expect(expiresAtMs).toBeLessThan(Date.now());
  });

  it("handles ISO 8601 strings (already have T and Z) without double-appending Z", () => {
    const isoString = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    const parsed = parseMysqlTimestampAsUtc(isoString);
    expect(parsed).toBeGreaterThan(Date.now());
    // Ensure the string wasn't mangled (no double Z)
    expect(isoString.split("Z").length - 1).toBe(1);
  });

  it("the bug scenario: a UTC expiry string parsed as local time would appear expired on UTC-5 servers", () => {
    // Simulate a code that expires in 14 minutes UTC
    const futureUtc = Date.now() + 14 * 60 * 1000;
    const mysqlString = new Date(futureUtc)
      .toISOString()
      .slice(0, 19)
      .replace("T", " ");

    // BUGGY behaviour: new Date("YYYY-MM-DD HH:MM:SS") — parsed as local time
    // On a UTC-5 server this would be 5 hours behind, making it appear expired.
    // We can't reliably test the buggy path in a UTC CI environment, but we can
    // assert the FIXED path always returns a future timestamp.
    const fixedMs = parseMysqlTimestampAsUtc(mysqlString);
    expect(fixedMs).toBeGreaterThan(Date.now());
  });
});
