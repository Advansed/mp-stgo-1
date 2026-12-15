import { describe, expect, it } from "vitest";
import { invoiceTaskLabel } from "./invoiceTask";

describe("invoiceTaskLabel", () => {
  it("shows the work type when there is no description", () => {
    expect(invoiceTaskLabel("Поверка", "")).toBe("Поверка");
  });

  it("joins work type and description", () => {
    expect(invoiceTaskLabel("Поверка", "замена счётчика")).toBe("Поверка - замена счётчика");
  });

  it("keeps the description when the work type is missing", () => {
    expect(invoiceTaskLabel("", "замена счётчика")).toBe("замена счётчика");
  });

  it("returns an empty string when both are missing", () => {
    expect(invoiceTaskLabel("  ", null)).toBe("");
  });
});
