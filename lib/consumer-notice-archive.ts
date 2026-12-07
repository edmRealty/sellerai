// A generated PDF is not a completed signature until its listing archive exists.
export function canCompleteSignature(listingId: string | undefined, archived: boolean): boolean {
  return typeof listingId === "string" && listingId.trim().length > 0 && archived === true;
}

export type ArchivedDocument = {
  kind?: string | null;
  status?: string | null;
  storage_path?: string | null;
};

/** Staff may mark paperwork signed only when a signed file is actually stored. */
export function hasArchivedDocument(
  documents: ArchivedDocument[] | null | undefined,
  kind: string
): boolean {
  if (!documents?.length) return false;
  return documents.some(
    (document) =>
      document.kind === kind &&
      document.status === "signed" &&
      typeof document.storage_path === "string" &&
      document.storage_path.trim().length > 0
  );
}
