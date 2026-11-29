/* =========================================
   tickets-db.js — Base de données FIREBASE
   Remplace l'ancienne version localStorage.
   Toutes les fonctions sont désormais async.
   Fallback localStorage conservé hors-ligne.
   ========================================= */

const TicketsDB = (() => {

  /* ---- Clés ---- */
  const LS_KEY       = 'bbq_tickets';          // fallback localStorage
  const LS_PASS_KEY  = 'bbq_controller_pass';
  const DEFAULT_PASS = 'BBQ2024';
  const COLLECTION   = 'tickets';              // collection Firestore
  const CONFIG_DOC   = 'bbq_config/settings';  // doc pour le mot de passe

  /* =========================================
     HELPERS
     ========================================= */

  function isFirebaseReady() {
    return typeof firebase !== 'undefined' && typeof db !== 'undefined';
  }

  function lsGetAll() {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}'); }
    catch { return {}; }
  }

  function lsSaveAll(data) {
    localStorage.setItem(LS_KEY, JSON.stringify(data));
  }

  /* =========================================
     AJOUTER UN BILLET
     ========================================= */

  async function addTicket(ticket) {
    const ticketObj = {
      ...ticket,
      used:      false,
      usedAt:    null,
      createdAt: ticket.paidAt || new Date().toISOString()
    };

    // 1️⃣ Toujours sauvegarder dans localStorage (fallback instantané)
    const local = lsGetAll();
    local[ticket.ticketNumber] = ticketObj;
    lsSaveAll(local);

    // 2️⃣ Sauvegarder dans Firebase si disponible
    if (isFirebaseReady()) {
      try {
        await db.collection(COLLECTION).doc(ticket.ticketNumber).set(ticketObj);
        console.log('✅ Billet sauvegardé dans Firebase:', ticket.ticketNumber);
      } catch (err) {
        console.error('❌ Erreur Firebase addTicket:', err);
        // Le billet est déjà dans localStorage — pas de problème
      }
    }

    return ticketObj;
  }

  /* =========================================
     RÉCUPÉRER UN BILLET
     ========================================= */

  async function getTicket(code) {
    // 1️⃣ Essayer Firebase d'abord (source de vérité)
    if (isFirebaseReady()) {
      try {
        const doc = await db.collection(COLLECTION).doc(code).get();
        if (doc.exists) {
          const data = doc.data();
          // Synchroniser dans localStorage
          const local = lsGetAll();
          local[code] = data;
          lsSaveAll(local);
          return data;
        } else {
          return null;
        }
      } catch (err) {
        console.warn('Firebase getTicket error, fallback localStorage:', err);
      }
    }

    // 2️⃣ Fallback localStorage
    const local = lsGetAll();
    return local[code] || null;
  }

  /* =========================================
     VERSION SYNCHRONE (pour compatibilité)
     Utilise uniquement localStorage
     ========================================= */

  function getTicketSync(code) {
    const local = lsGetAll();
    return local[code] || null;
  }

  /* =========================================
     MARQUER UN BILLET COMME UTILISÉ
     ========================================= */

  async function markUsed(code) {
    const usedAt = new Date().toLocaleString('fr-FR', {
      day: '2-digit', month: 'long', year: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    });

    // 1️⃣ Mettre à jour localStorage
    const local = lsGetAll();
    if (!local[code]) return false;
    local[code].used   = true;
    local[code].usedAt = usedAt;
    lsSaveAll(local);

    // 2️⃣ Mettre à jour Firebase
    if (isFirebaseReady()) {
      try {
        await db.collection(COLLECTION).doc(code).update({ used: true, usedAt });
        console.log('✅ Billet marqué utilisé dans Firebase:', code);
      } catch (err) {
        console.error('❌ Erreur Firebase markUsed:', err);
      }
    }

    return true;
  }

  /* =========================================
     RÉCUPÉRER TOUS LES BILLETS
     ========================================= */

  function getAll() {
    // Version synchrone (localStorage) pour compatibilité contrôleur
    return lsGetAll();
  }

  async function getAllAsync() {
    if (isFirebaseReady()) {
      try {
        const snapshot = await db.collection(COLLECTION).orderBy('createdAt', 'desc').get();
        const result = {};
        snapshot.forEach(doc => { result[doc.id] = doc.data(); });
        // Synchroniser localStorage
        lsSaveAll(result);
        return result;
      } catch (err) {
        console.warn('Firebase getAllAsync error, fallback localStorage:', err);
      }
    }
    return lsGetAll();
  }

  /* =========================================
     ÉCOUTE EN TEMPS RÉEL (onSnapshot)
     Pour le tableau de bord contrôleur
     ========================================= */

  function listenToTickets(callback) {
    if (!isFirebaseReady()) {
      // Pas de Firebase → retourner les données localStorage immédiatement
      callback(lsGetAll());
      return () => {}; // unsubscribe no-op
    }

    const unsubscribe = db.collection(COLLECTION)
      .orderBy('createdAt', 'desc')
      .onSnapshot(snapshot => {
        const result = {};
        snapshot.forEach(doc => { result[doc.id] = doc.data(); });
        // Synchroniser localStorage
        lsSaveAll(result);
        callback(result);
      }, err => {
        console.error('Firebase onSnapshot error:', err);
        callback(lsGetAll()); // fallback
      });

    return unsubscribe; // appeler pour arrêter l'écoute
  }

  /* =========================================
     MOT DE PASSE CONTRÔLEUR
     ========================================= */

  function checkPassword(pass) {
    const stored = localStorage.getItem(LS_PASS_KEY) || DEFAULT_PASS;
    return pass === stored;
  }

  function setPassword(newPass) {
    localStorage.setItem(LS_PASS_KEY, newPass);
    // Optionnel : sauvegarder dans Firebase aussi
    if (isFirebaseReady()) {
      db.doc(CONFIG_DOC).set({ controllerPass: newPass }, { merge: true })
        .catch(err => console.warn('Firebase setPassword error:', err));
    }
  }

  /* =========================================
     EXPORT CSV
     ========================================= */

  function exportCSV(tickets) {
    const data = tickets || Object.values(lsGetAll());
    const rows = [
      ['Code', 'Prénom', 'Nom', 'Email', 'Téléphone', 'Type', 'Qté', 'Montant FCFA', 'Paiement', 'Date achat', 'Utilisé', 'Date utilisation']
    ];
    data.forEach(t => {
      rows.push([
        t.ticketNumber,
        t.prenom,
        t.nom,
        t.email,
        t.phone,
        t.typeName,
        t.qty,
        t.total,
        t.method === 'orange' ? 'Orange Money' : 'Wave',
        t.createdAt || t.paidAt || '',
        t.used ? 'OUI' : 'NON',
        t.usedAt || ''
      ]);
    });
    const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = 'billets-bbq-' + new Date().toISOString().slice(0, 10) + '.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  /* ---- API publique ---- */
  return {
    addTicket,
    getTicket,
    getTicketSync,
    markUsed,
    getAll,
    getAllAsync,
    listenToTickets,
    checkPassword,
    setPassword,
    exportCSV
  };

})();
