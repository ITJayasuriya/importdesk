import { expect, it } from "vitest";
import { readUtf8 } from "./utf8";

it.each([
  [0xff],
  [0xc0, 0xaf],
  [0xe2, 0x82],
  [0xed, 0xa0, 0x80],
  [0xf4, 0x90, 0x80, 0x80],
])(
  "rejects malformed UTF-8 bytes %j rather than changing a JSON value",
  async (...bytes) => {
    const file = new Blob(['{"value":"', new Uint8Array(bytes), '"}']);
    await expect(readUtf8(file)).rejects.toThrow("Cannot decode file as UTF-8");
  },
);

it("accepts BOM and exact valid Unicode, including a literal replacement character", async () => {
  const text = JSON.stringify({ value: "000123 · Chaise é · 椅子 · � · 🪑" });
  expect(await readUtf8(new Blob(["\ufeff", text]))).toBe(text);
  expect(await readUtf8(new Blob([text]))).toBe(text);
});
