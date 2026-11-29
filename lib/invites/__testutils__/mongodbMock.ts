/* Test-only stand-in for the `mongodb` package (the real one ships ESM that Jest cannot load). */
let counter = 0;

export class ObjectId {
  private hex: string;
  constructor(id?: string | ObjectId) {
    if (id === undefined) {
      counter += 1;
      this.hex = (Date.now().toString(16).padStart(12, "0") + counter.toString(16).padStart(12, "0")).slice(-24);
    } else {
      const s = String(id);
      if (!/^[0-9a-f]{24}$/i.test(s)) throw new Error("Argument passed in must be a string of 24 hex characters");
      this.hex = s.toLowerCase();
    }
  }
  static isValid(id: unknown): boolean {
    return typeof id === "string" ? /^[0-9a-f]{24}$/i.test(id) : id instanceof ObjectId;
  }
  toString() { return this.hex; }
  toHexString() { return this.hex; }
  equals(other: unknown) { return String(other) === this.hex; }
}
