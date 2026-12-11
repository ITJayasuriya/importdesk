import { expect, it } from "vitest";
import { readDestinationSchema } from "./destination-schema";
import {
  destinationMappingProblems,
  suggestDestinationMapping,
} from "./schema-mapping";

const { fields } = readDestinationSchema(
  JSON.stringify({
    version: 1,
    id: "orders",
    label: "Orders",
    fields: [
      {
        id: "order_id",
        label: "Order",
        type: "string",
        required: true,
        unique: true,
      },
      {
        id: "memo",
        label: "Memo",
        type: "string",
        required: false,
        unique: false,
      },
    ],
  }),
);
it("suggests exact normalized IDs only and retains positional ambiguity", () => {
  expect(
    suggestDestinationMapping(fields, [" Memo ", "Order-ID", "order id"]),
  ).toEqual({ order_id: null, memo: 0 });
  expect(suggestDestinationMapping(fields, ["order-id", "unrelated"])).toEqual({
    order_id: 0,
    memo: null,
  });
});
it("permits absent optional mappings but rejects invalid and shared columns", () => {
  const check = (mapping: Record<string, number | null>) =>
    destinationMappingProblems(fields, mapping, ["id", "memo"]);
  expect(check({ order_id: 0, memo: null })).toEqual([]);
  expect(check({ order_id: 0 })).toEqual([]);
  expect(check({})).toEqual(["Order: choose a source column."]);
  expect(check({ order_id: 0, memo: 0 })).toHaveLength(2);
  for (const memo of [-1, 2, 0.5, NaN, Infinity])
    expect(check({ order_id: 0, memo })).toEqual([
      "Memo: source column is unavailable.",
    ]);
  // Unknown mapping keys cannot reserve columns for fields outside the schema.
  expect(check({ order_id: 0, unrelated: 0 })).toEqual([]);
});
