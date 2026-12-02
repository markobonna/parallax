import { BlobStore } from "./blob-store";
import { LiveSiteStore } from "./live-site-store";
import { FileStore, type Store } from "./store";

export type Persistence = "file" | "blob" | "ephemeral";

export function persistenceKind(): Persistence {
  if (process.env.BLOB_READ_WRITE_TOKEN) return "blob";
  if (process.env.VERCEL && !process.env.PARALLAX_DATA_DIR) return "ephemeral";
  return "file";
}

export function resolveStore(): { store: Store; persistence: Persistence } {
  const persistence = persistenceKind();
  if (persistence === "blob") return { store: new BlobStore(), persistence };
  // On someone's own computer: also show everything from the live site.
  if (!process.env.VERCEL) return { store: new LiveSiteStore(new FileStore()), persistence };
  return { store: new FileStore(), persistence };
}
