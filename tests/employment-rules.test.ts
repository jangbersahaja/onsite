import {
  effectiveEmploymentStatus,
  hasEmploymentAccess,
  isClockInStale,
} from "@/lib/employment-rules";
import assert from "node:assert/strict";
import test from "node:test";

const today = "2026-12-07";

test("active staff always have access; inactive staff never do", () => {
  assert.equal(
    hasEmploymentAccess(
      { employmentStatus: "active", leaveEndsOn: null },
      today,
    ),
    true,
  );
  assert.equal(
    hasEmploymentAccess(
      { employmentStatus: "inactive", leaveEndsOn: "2020-01-01" },
      today,
    ),
    false,
  );
});

test("on leave blocks through the last leave day and restores the day after", () => {
  const onLeave = { employmentStatus: "on_leave" as const, leaveEndsOn: today };
  assert.equal(hasEmploymentAccess(onLeave, today), false);
  assert.equal(hasEmploymentAccess(onLeave, "2026-12-08"), true);
});

test("on leave without an end date stays blocked", () => {
  assert.equal(
    hasEmploymentAccess(
      { employmentStatus: "on_leave", leaveEndsOn: null },
      today,
    ),
    false,
  );
});

test("an expired leave is shown as active to managers", () => {
  assert.equal(
    effectiveEmploymentStatus(
      { employmentStatus: "on_leave", leaveEndsOn: "2026-12-01" },
      today,
    ),
    "active",
  );
  assert.equal(
    effectiveEmploymentStatus(
      { employmentStatus: "inactive", leaveEndsOn: null },
      today,
    ),
    "inactive",
  );
});

test("clock-in staleness uses a 30 day threshold and treats no clock-in as stale", () => {
  const now = new Date("2026-12-07T00:00:00Z");
  assert.equal(isClockInStale(null, now), true);
  assert.equal(isClockInStale(new Date("2026-11-10T00:00:00Z"), now), false);
  assert.equal(isClockInStale(new Date("2026-11-01T00:00:00Z"), now), true);
});
