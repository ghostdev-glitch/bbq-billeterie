/* =========================================
   firebase-config.js — Configuration Firebase
   Projet : bbq-billeterie
   ========================================= */

const FIREBASE_CONFIG = {
  apiKey:            "AIzaSyDAQegCAIg-WlcCN-Im1VLONYItZsNGP7U",
  authDomain:        "bbq-billeterie.firebaseapp.com",
  projectId:         "bbq-billeterie",
  storageBucket:     "bbq-billeterie.firebasestorage.app",
  messagingSenderId: "360666862501",
  appId:             "1:360666862501:web:ae8efad65b75c20a988e4c",
  measurementId:     "G-GZP358H2RV"
};

/* =========================================
   Initialisation Firebase (SDK compat v9)
   ========================================= */
firebase.initializeApp(FIREBASE_CONFIG);
const db = firebase.firestore();

// Persistance hors-ligne (fallback si pas de connexion internet)
db.enablePersistence({ synchronizeTabs: true })
  .catch(err => {
    if (err.code === 'failed-precondition') {
      console.warn('Firebase: plusieurs onglets ouverts, persistance désactivée');
    } else if (err.code === 'unimplemented') {
      console.warn('Firebase: navigateur non supporté pour la persistance hors-ligne');
    }
  });

console.log('🔥 Firebase connecté — Projet: bbq-billeterie');
