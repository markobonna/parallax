import { BlobStore } from "./blob-store";
import { FileStore, type Store } from "./store";

export type Persistence = "file" | "blob" | "ephemeral";

export function persistenceKind(): Persistence {
  if (process.env.BLOB_READ_WRITE_TOKEN) return "blob";
  if (process.env.VERCEL && !process.env.WIKICOLLIDE_DATA_DIR) return "ephemeral";
  return "file";
}

export function resolveStore(): { store: Store; persistence: Persistence } {
  const persistence = persistenceKind();
  if (persistence === "blob") return { store: new BlobStore(), persistence };
  return { store: new FileStore(), persistence };
}
