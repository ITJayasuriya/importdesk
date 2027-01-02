// File.text() silently replaces damaged bytes, which would change imported rules or repairs.
export async function readUtf8(file: Blob): Promise<string> {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error(
      "Cannot decode file as UTF-8. Export it as UTF-8 and choose it again.",
    );
  }
}
