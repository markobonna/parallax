import { BlobStore } from "./blob-store";
import { FileStore, type Store } from "./store";

export type Persistence = "file" | "blob" | "ephemeral";

export function resolveStore(): { store: Store; persistence: Persistence } {
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    return { store: new BlobStore(), persistence: "blob" };
  }
  if (process.env.VERCEL && !process.env.WIKICOLLIDE_DATA_DIR) {
    return { store: new FileStore(), persistence: "ephemeral" };
  }
  return { store: new FileStore(), persistence: "file" };
}
