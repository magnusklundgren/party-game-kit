import fs from 'node:fs';
import path from 'node:path';

export interface Store<T> {
  load(): T | null;
  save(value: T): void;
}

/** Keeps the party in one JSON file, so a restart carries on where it stopped. */
export function fileStore<T extends { version: number }>(file: string, version: number): Store<T> {
  return {
    load() {
      if (!fs.existsSync(file)) return null;
      try {
        const value = JSON.parse(fs.readFileSync(file, 'utf8')) as T;
        if (value?.version !== version) throw new Error(`expected version ${version}`);
        return value;
      } catch (error) {
        const aside = `${file}.unreadable-${Date.now()}`;
        fs.renameSync(file, aside);
        console.error(`Could not read ${file}. Kept it as ${aside} and started a new party.`, error);
        return null;
      }
    },
    save(value) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      // Write and rename, so a crash halfway never leaves half a file.
      fs.writeFileSync(`${file}.tmp`, JSON.stringify(value), { mode: 0o600 });
      fs.renameSync(`${file}.tmp`, file);
    },
  };
}

export function memoryStore<T>(): Store<T> {
  let saved: string | null = null;
  return {
    load: () => (saved === null ? null : (JSON.parse(saved) as T)),
    save: (value) => void (saved = JSON.stringify(value)),
  };
}
