// Inizializzazione Firebase (SDK modulare da CDN). La config la genera npm run setup.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.18.0/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

export * from 'https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js';
export * from 'https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js';
