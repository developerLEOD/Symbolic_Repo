import { initializeApp } from "firebase/app";
import { getFirestore, doc, getDocFromServer } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import firebaseConfig from "../../firebase-applet-config.json";
import { isFirestoreQuotaExceeded } from "./firestoreCircuitBreaker";

const app = initializeApp(firebaseConfig);

export const db = getFirestore(
  app,
  (firebaseConfig as any).firestoreDatabaseId || "(default)"
);

export const auth = getAuth(app);

// Connection health check path per Firebase Skill mandate
export async function testConnection() {
  if (isFirestoreQuotaExceeded()) return;
  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("Please check your Firebase configuration.");
    }
  }
}
testConnection();



