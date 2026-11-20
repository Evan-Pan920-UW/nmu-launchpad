// Firebase app + Auth for sign-in. This web config is public (it only identifies the project).
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";

const firebaseConfig = {
  apiKey: "AIzaSyDOt3cEU7TBJeJiP8_WmCz0pfwM2ZRIIZQ",
  authDomain: "info492-nmu.firebaseapp.com",
  projectId: "info492-nmu",
  storageBucket: "info492-nmu.firebasestorage.app",
  messagingSenderId: "539741061339",
  appId: "1:539741061339:web:b4f0f430c12485bce74cfe",
};

export const firebaseApp = initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
