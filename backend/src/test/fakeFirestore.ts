/** Minimal in-memory Firestore used to exercise transaction logic in unit tests. */

type Stored = Record<string, unknown>;

export const INCREMENT = "__increment";
export const SERVER_TIMESTAMP = "__serverTimestamp";

function isIncrement(value: unknown): value is { [INCREMENT]: number } {
  return typeof value === "object" && value !== null && INCREMENT in value;
}

function resolve(value: unknown, previous: unknown): unknown {
  if (isIncrement(value)) return Number(previous ?? 0) + value[INCREMENT];
  return value;
}

class FakeSnapshot {
  constructor(
    readonly id: string,
    private readonly dataValue: Stored | undefined,
    readonly ref?: FakeDocRef,
  ) {}

  get exists(): boolean {
    return this.dataValue !== undefined;
  }

  data(): Stored | undefined {
    return this.dataValue;
  }
}

class FakeDocRef {
  constructor(
    private readonly db: FakeFirestore,
    readonly path: string,
    readonly id: string,
  ) {}

  async get(): Promise<FakeSnapshot> {
    return new FakeSnapshot(this.id, this.db.read(this.path), this);
  }

  async set(data: Stored, options?: { merge?: boolean }): Promise<void> {
    const previous = options?.merge ? this.db.read(this.path) ?? {} : {};
    const next: Stored = { ...previous };
    for (const [key, value] of Object.entries(data)) {
      next[key] = resolve(value, previous[key]);
    }
    this.db.write(this.path, next);
  }

  async update(data: Stored): Promise<void> {
    const previous = this.db.read(this.path);
    if (!previous) throw new Error("NOT_FOUND");
    const next: Stored = { ...previous };
    for (const [key, value] of Object.entries(data)) {
      next[key] = resolve(value, previous[key]);
    }
    this.db.write(this.path, next);
  }

  async delete(): Promise<void> {
    this.db.remove(this.path);
  }

  collection(name: string): FakeCollectionRef {
    return new FakeCollectionRef(this.db, `${this.path}/${name}`);
  }
}

class FakeQuery {
  private field?: string;
  private value?: unknown;
  private max = Number.MAX_SAFE_INTEGER;

  constructor(
    private readonly db: FakeFirestore,
    private readonly collectionPath: string,
  ) {}

  where(field: string, _op: string, value: unknown): this {
    this.field = field;
    this.value = value;
    return this;
  }

  orderBy(_field: string, _direction?: string): this {
    return this;
  }

  limit(n: number): this {
    this.max = n;
    return this;
  }

  async get(): Promise<{ docs: FakeSnapshot[]; empty: boolean }> {
    const docs = this.db
      .list(this.collectionPath)
      .filter(({ id, data }) => {
        if (this.field && data[this.field] !== this.value) return false;
        return true;
      })
      .slice(0, this.max)
      .map(({ id, data }) => new FakeSnapshot(id, data, this.db.collection(this.collectionPath).doc(id)));
    return { docs, empty: docs.length === 0 };
  }
}

class FakeCollectionRef {
  constructor(
    private readonly db: FakeFirestore,
    readonly path: string,
  ) {}

  doc(id?: string): FakeDocRef {
    const docId = id ?? this.db.nextId();
    return new FakeDocRef(this.db, `${this.path}/${docId}`, docId);
  }

  where(field: string, op: string, value: unknown): FakeQuery {
    return new FakeQuery(this.db, this.path).where(field, op, value);
  }

  orderBy(field: string, direction?: string): FakeQuery {
    return new FakeQuery(this.db, this.path).orderBy(field, direction);
  }

  limit(n: number): FakeQuery {
    return new FakeQuery(this.db, this.path).limit(n);
  }

  async get(): Promise<{ docs: FakeSnapshot[]; empty: boolean }> {
    return new FakeQuery(this.db, this.path).get();
  }
}

class FakeTransaction {
  constructor(private readonly db: FakeFirestore) {}

  get(ref: FakeDocRef | FakeQuery): Promise<unknown> {
    return ref.get();
  }

  set(ref: FakeDocRef, data: Stored, options?: { merge?: boolean }): Promise<void> {
    return ref.set(data, options);
  }

  update(ref: FakeDocRef, data: Stored): Promise<void> {
    return ref.update(data);
  }

  delete(ref: FakeDocRef): Promise<void> {
    return ref.delete();
  }
}

export class FakeFirestore {
  private readonly docs = new Map<string, Stored>();
  private counter = 0;

  collection(path: string): FakeCollectionRef {
    return new FakeCollectionRef(this, path);
  }

  async runTransaction<T>(fn: (tx: FakeTransaction) => Promise<T>): Promise<T> {
    return fn(new FakeTransaction(this));
  }

  read(path: string): Stored | undefined {
    return this.docs.get(path);
  }

  write(path: string, data: Stored): void {
    this.docs.set(path, data);
  }

  remove(path: string): void {
    this.docs.delete(path);
  }

  list(collectionPath: string): Array<{ id: string; data: Stored }> {
    const prefix = `${collectionPath}/`;
    const result: Array<{ id: string; data: Stored }> = [];
    for (const [path, data] of this.docs.entries()) {
      if (!path.startsWith(prefix)) continue;
      const rest = path.slice(prefix.length);
      if (rest.includes("/")) continue;
      result.push({ id: rest, data });
    }
    return result;
  }

  nextId(): string {
    this.counter += 1;
    return `generated-${this.counter}`;
  }
}
