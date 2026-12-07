import {initializeApp} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js";
import {
  browserPopupRedirectResolver, GoogleAuthProvider, inMemoryPersistence, initializeAuth,
  linkWithPopup, signInWithEmailAndPassword, signInWithPopup, signOut,
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";

const app = initializeApp({
  apiKey: "AIzaSyAhH-owGEKDgxKNZZile48Yk5579JijUJY",
  authDomain: "groundworknyc.firebaseapp.com",
  projectId: "groundworknyc",
  storageBucket: "groundworknyc.firebasestorage.app",
  messagingSenderId: "795941018249",
  appId: "1:795941018249:web:875eaa568dd2bad6c98458",
});
const auth = initializeAuth(app, {persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver});
const provider = new GoogleAuthProvider();
provider.setCustomParameters({prompt: "select_account"});

async function credentials({user}) {
  const idToken = await user.getIdToken(true);
  return {idToken, refreshToken: user.refreshToken};
}

export function googleSignIn() {
  return signInWithPopup(auth, provider).then(credentials);
}

export async function prepareGoogleLink(email, password, expectedUid) {
  const {user} = await signInWithEmailAndPassword(auth, email, password);
  if (!expectedUid || user.uid !== expectedUid || !user.emailVerified) {
    await signOut(auth);
    throw Object.assign(new Error("Account verification failed."), {code: "auth/user-mismatch"});
  }
}

export function googleLink() {
  return linkWithPopup(auth.currentUser, provider).then(credentials);
}

export function clearProvider() {
  return signOut(auth);
}
