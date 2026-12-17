import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

export function resolveDataFilePath(filename: string): string {
  const customDir = process.env.TRUSTRAG_DATA_DIR?.trim();
  if (customDir) {
    return path.join(/*turbopackIgnore: true*/ customDir, filename);
  }
  return path.join(/*turbopackIgnore: true*/ process.cwd(), "data", filename);
}

export function createJsonStore<T>(
  filename: string,
  normalize: (parsed: unknown) => T,
) {
  // Serialize writes in-process so atomic temp-file renames never race.
  let writeQueue: Promise<unknown> = Promise.resolve();

  function enqueue<R>(task: () => Promise<R>): Promise<R> {
    const next = writeQueue.then(task, task);
    writeQueue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  async function read(): Promise<T> {
    const filePath = resolveDataFilePath(filename);
    try {
      const raw = await readFile(/*turbopackIgnore: true*/ filePath, "utf8");
      return normalize(JSON.parse(raw));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return normalize(null);
      }
      throw error;
    }
  }

  async function writeUnsafe(value: T): Promise<void> {
    const filePath = resolveDataFilePath(filename);
    await mkdir(path.dirname(filePath), { recursive: true });
    const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(tempPath, JSON.stringify(value, null, 2), "utf8");
    await rename(tempPath, filePath);
  }

  return {
    filePath: () => resolveDataFilePath(filename),
    read,
    write: (value: T) => enqueue(() => writeUnsafe(value)),
    update: <R>(updater: (current: T) => Promise<{ next: T; result: R }> | { next: T; result: R }) =>
      enqueue(async () => {
        const current = await read();
        const { next, result } = await updater(current);
        await writeUnsafe(next);
        return result;
      }),
  };
}
