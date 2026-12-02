import { getFirestore, Timestamp, type Firestore } from "firebase-admin/firestore";
import { initFirebaseAdmin } from "./firebase.js";

let firestore: Firestore | undefined;

export function getDb(): Firestore {
  if (!firestore) {
    initFirebaseAdmin();
    firestore = getFirestore();
  }
  return firestore;
}

export function toDate(value: unknown): Date {
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  if (typeof value === "string" || typeof value === "number") {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return new Date();
}

export function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}
